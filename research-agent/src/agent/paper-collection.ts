import type { CompletionModel } from "@anvia/core/completion";
import {
  findPaper,
  savePaper,
  saveAnalysis,
  type Database,
  type ResearchOptions,
} from "../db/academic.ts";
import { extractFields, type ExtractFields } from "../pipelines/extract-abstraction.ts";
import { assessTitle, titleRequirements } from "../pipelines/match-topic.ts";
import { humanizeAssessment } from "../pipelines/humanize-prose.ts";
import {
  academicSearch,
  fetchWorks,
  type AcademicSearch,
  type FetchWorks,
  type ParsedWork,
} from "./tools/openalex.ts";
import { downloadPdf } from "./tools/paper-pdf.ts";
import type { LiteratureRow } from "./literature.ts";
import { topicAspects, type TopicAssessment } from "../domain/topic-scoring.ts";

export type ResearchContext = {
  db: Database;
  root: string;
  runId: number;
  options: ResearchOptions;
  model: CompletionModel;
  signal: AbortSignal;
};

type StoredPaper = Pick<LiteratureRow, "title" | "url" | "paperId" | "year"> & {
  abstractionId: number;
  abstract: string;
  results: string | null;
  pdfUrl: string | null;
  pdfPath: string | null;
};

export function collection(db: Database) {
  return db
    .query<StoredPaper, []>(`SELECT p.id paperId, p.title, p.url, p.publication_year year,
      p.pdf_url pdfUrl, p.pdf_path pdfPath, a.id abstractionId, a.original_text abstract, a.results
      FROM papers p JOIN abstractions a ON a.id = (
        SELECT max(id) FROM abstractions WHERE paper_id=p.id AND deleted_at IS NULL AND trim(original_text)<>''
      ) WHERE p.deleted_at IS NULL ORDER BY p.id`)
    .all();
}

const maxQueriesPerRun = 6;
const maxPagesPerQuery = 5;

type QueryState = {
  query: string;
  page: number;
  exhausted: boolean;
};

export type DiscoveryDeps = {
  search?: AcademicSearch;
  fetchWorks?: FetchWorks;
  extractFields?: ExtractFields;
  log?: (message: string) => void;
};

export function discovery(ctx: ResearchContext, deps: DiscoveryDeps = {}) {
  const { db, runId, options, model, signal } = ctx;
  const search = deps.search ?? academicSearch(options);
  const fetch = deps.fetchWorks ?? fetchWorks;
  const extract = deps.extractFields ?? extractFields;
  const log = deps.log ?? console.log;
  const queries: QueryState[] = [];
  const byQuery = new Map<string, QueryState>();
  const candidates: string[] = [];
  const candidateTitles = new Map<string, string>();
  const candidateSet = new Set<string>();
  const fetched = new Set<string>();
  let imported = 0;
  function addCandidates(rows: readonly { externalId: string; title: string }[]) {
    for (const row of rows) {
      if (candidateSet.has(row.externalId)) continue;

      candidateSet.add(row.externalId);
      candidateTitles.set(row.externalId, row.title);
      candidates.push(row.externalId);
    }
  }
  async function loadPage(state: QueryState) {
    const page = state.page + 1;
    const result = await search(state.query, page, signal);
    addCandidates(result.candidates);
    state.page = page;

    if (!result.hasMore || result.candidates.length === 0 || page >= maxPagesPerQuery) {
      state.exhausted = true;
    }
  }
  async function register(query: string) {
    const key = query.trim().toLowerCase();
    const existing = byQuery.get(key);

    if (existing) return existing;

    if (queries.length >= maxQueriesPerRun) {
      throw new Error("Search limit reached. Call web_fetch to import the candidates.");
    }

    const state: QueryState = { query, page: 0, exhausted: false };
    const before = candidates.length;
    queries.push(state);
    byQuery.set(key, state);
    await loadPage(state);
    db.query(
      "INSERT INTO research_queries (run_id,provider,query,result_count) VALUES (?, 'openalex', ?, ?)",
    ).run(runId, query, candidates.length - before);
    return state;
  }
  function pending() {
    return candidates.filter((id) => !fetched.has(id));
  }
  async function nextCandidates() {
    while (true) {
      const state = queries.find((query) => !query.exhausted);

      if (!state) return false;

      const before = candidates.length;
      await loadPage(state);

      if (candidates.length > before) return true;
    }
  }
  return {
    async search(query: string, relatedQuery: string) {
      await register(query);
      const relatedKey = relatedQuery.trim().toLowerCase();

      if (
        pending().length + imported < options.limit &&
        relatedKey &&
        relatedKey !== query.trim().toLowerCase()
      ) {
        try {
          await register(relatedQuery);
        } catch (error) {
          if (!(error instanceof Error) || !error.message.startsWith("Search limit reached")) {
            throw error;
          }
        }
      }

      return pending()
        .slice(0, 30)
        .map((id) => `${id}: ${candidateTitles.get(id) ?? ""}`)
        .join("\n");
    },
    async importPapers() {
      const titles: string[] = [];
      while (imported < options.limit) {
        const pendingIds = pending();

        if (!pendingIds.length) {
          if (!(await nextCandidates())) break;

          continue;
        }

        const ids = pendingIds.slice(0, Math.min(10, options.limit - imported + 4));
        for (const id of ids) fetched.add(id);
        let works: ParsedWork[];
        try {
          works = await fetch(ids, signal);
        } catch (error) {
          if (signal.aborted) throw error;

          const reason = error instanceof Error ? error.message : "fetch failed";
          log(`Skipped ${ids.join(", ")}: ${reason}`);
          continue;
        }
        for (const { paper, authors } of works) {
          signal.throwIfAborted();

          if (imported >= options.limit) break;

          if (findPaper(db, paper) !== null) continue;

          let paperId: number;
          try {
            const fields = await extract(model, paper.abstract, signal);
            signal.throwIfAborted();
            paperId = savePaper(db, paper, authors, fields);
          } catch (error) {
            if (signal.aborted) throw error;

            const reason = error instanceof Error ? error.message : "extraction failed";
            log(`Skipped ${paper.externalId}: ${reason}`);
            continue;
          }
          imported++;
          titles.push(`P${paperId}: ${paper.title}`);
          log(`Imported ${imported}/${options.limit}: ${paper.externalId}`);
        }
      }
      return {
        imported,
        target: options.limit,
        newTitles: titles.join("\n"),
        collectionSize: collection(db).length,
      };
    },
    get imported() {
      return imported;
    },
  };
}

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });

export function outcomeExcerpt(abstract: string, results: string | null) {
  if (!results) return null;

  const terms = new Set(results.toLowerCase().match(/[\p{L}]{5,}|\d+(?:\.\d+)?%?/gu));
  const excerpts: string[] = [];
  for (const { segment } of segmenter.segment(abstract)) {
    const words = new Set(segment.toLowerCase().match(/[\p{L}]{5,}|\d+(?:\.\d+)?%?/gu));
    let score = 0;
    for (const word of words) {
      if (terms.has(word)) score += /^\d/.test(word) ? 3 : 1;

      if (score >= 3) {
        excerpts.push(segment.trim());
        break;
      }
    }
  }
  return excerpts.join(" […] ") || null;
}

function supportingExcerpt(abstract: string, analysis: TopicAssessment, outcomes: string | null) {
  const claims = [analysis.reason, ...topicAspects.map((key) => analysis[`${key}Coverage`])];
  const quoted = [outcomes, ...topicAspects.map((key) => analysis[`${key}Evidence`])].join(" ");
  const tokens = /[\p{L}]{4,}|\d+(?:\.\d+)?%?/gu;
  const missing = new Set(claims.join(" ").toLowerCase().match(tokens));
  for (const word of quoted.toLowerCase().match(tokens) ?? []) missing.delete(word);
  const excerpts: string[] = [];
  for (const { segment } of segmenter.segment(abstract)) {
    const words = segment.toLowerCase().match(tokens);

    if (words?.some((word) => missing.has(word))) excerpts.push(segment.trim());
  }
  return excerpts.join(" […] ") || null;
}

export async function analyzeCollection(ctx: ResearchContext) {
  const { db, runId, root, options, model, signal } = ctx;
  const papers = collection(db);

  if (!papers.length)
    throw new Error("No active paper with a usable abstract. Search a broader topic first.");

  const requirements = await titleRequirements(model, options.title, signal);
  const rows: LiteratureRow[] = [];
  for (const { abstract, results, abstractionId, pdfUrl, pdfPath, ...paper } of papers) {
    signal.throwIfAborted();
    const outcomeEvidence = outcomeExcerpt(abstract, results);
    const analysis = await assessTitle(
      model,
      options.title,
      abstract,
      signal,
      requirements,
      outcomeEvidence,
    );
    signal.throwIfAborted();
    const humanized = await humanizeAssessment(model, analysis, {
      language: options.language,
      signal,
    });
    saveAnalysis(db, runId, paper.paperId, abstractionId, humanized);
    rows.push({
      ...paper,
      ...humanized,
      outcomeEvidence,
      supportingEvidence: supportingExcerpt(abstract, analysis, outcomeEvidence),
    });
    console.log(
      `Analyzed ${rows.length}/${papers.length}: P${paper.paperId} ${humanized.relevance}`,
    );

    if (options.downloadPdf && pdfUrl && !pdfPath) {
      try {
        const path = await downloadPdf(root, pdfUrl, signal);
        db.query("UPDATE papers SET pdf_path=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").run(
          path,
          paper.paperId,
        );
      } catch {
        signal.throwIfAborted();
        console.warn(`P${paper.paperId}: could not save the open access PDF. Abstract retained.`);
      }
    }
  }
  return rows;
}
