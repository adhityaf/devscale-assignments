import { type Database, constants } from "bun:sqlite";
import { lstatSync, mkdirSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { type TopicAssessment, topicScoring } from "../domain/topic-scoring.ts";
import { openDatabase } from "./sqlite.ts";

export type { Database };

export type ResearchOptions = {
  title: string;
  limit: number;
  yearFrom: number | null;
  yearTo: number | null;
  language: "id" | "en";
  downloadPdf: boolean;
};

export type AcademicPaper = {
  source: string;
  externalId: string;
  doi: string | null;
  title: string;
  year: number | null;
  venue: string | null;
  url: string;
  pdfUrl: string | null;
  abstract: string;
};

type AbstractionFields = {
  background: string | null;
  objective: string | null;
  methodology: string | null;
  results: string | null;
  conclusion: string | null;
  keywords: string | null;
};

export function openWorkspace(root: string, options: { readonly?: boolean } = {}): Database {
  const selected = resolve(root);

  if (!lstatSync(selected).isDirectory()) {
    throw new Error("Workspace root must be a directory, not a symlink.");
  }

  const directory = join(realpathSync(selected), ".research");

  if (!options.readonly) {
    try {
      mkdirSync(directory, { mode: 0o700 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }

  const storage = lstatSync(directory, { throwIfNoEntry: false });

  if (!storage) {
    throw new Error("Workspace database does not exist.");
  }

  if (!storage.isDirectory()) {
    throw new Error("Workspace .research must be a directory, not a symlink.");
  }

  const path = join(directory, "research.sqlite");
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    const file = lstatSync(`${path}${suffix}`, { throwIfNoEntry: false });

    if (!file && suffix === "" && options.readonly) {
      throw new Error("Workspace database does not exist.");
    }

    if (file && (!file.isFile() || file.nlink !== 1)) {
      throw new Error(
        `Workspace research.sqlite${suffix} must be a regular file, not a symlink or hard link.`,
      );
    }
  }

  const flags = options.readonly
    ? constants.SQLITE_OPEN_READONLY
    : constants.SQLITE_OPEN_READWRITE | constants.SQLITE_OPEN_CREATE;
  return openDatabase(path, flags | constants.SQLITE_OPEN_NOFOLLOW);
}

export function beginResearch(
  db: Database,
  options: ResearchOptions,
  kind: "discovery" | "reanalyze" | "gap_analysis",
  modelId: string,
): number {
  const title = options.title.trim();
  const pdf = Number(options.downloadPdf);
  return db.transaction(() => {
    const research = db
      .query<{ id: number }, [string, string, number, number | null, number | null, number]>(`
      INSERT INTO research (title, language, paper_limit, year_from, year_to, download_pdf)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (title) WHERE deleted_at IS NULL DO UPDATE SET
        language = excluded.language,
        paper_limit = excluded.paper_limit,
        year_from = excluded.year_from,
        year_to = excluded.year_to,
        download_pdf = excluded.download_pdf,
        updated_at = CURRENT_TIMESTAMP
      RETURNING id
    `)
      .get(title, options.language, options.limit, options.yearFrom, options.yearTo, pdf)!;

    const { weights, relevantThreshold, partialThreshold, minimumCoverage, version } = topicScoring;
    const run = db
      .query(`
      INSERT INTO research_runs (
        research_id, research_title, run_type, status, paper_limit, year_from, year_to, language,
        download_pdf, focus_weight, object_weight, method_weight, context_weight, relevant_threshold,
        partial_threshold, minimum_coverage, scoring_version, model_id
      ) VALUES (?, ?, ?, 'running', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
      .run(
        research.id,
        title,
        kind,
        options.limit,
        options.yearFrom,
        options.yearTo,
        options.language,
        pdf,
        weights.focus,
        weights.object,
        weights.method,
        weights.context,
        relevantThreshold,
        partialThreshold,
        minimumCoverage,
        version,
        modelId,
      );
    return Number(run.lastInsertRowid);
  })();
}

function normalizeDoi(value: string | null): string | null {
  return (
    value
      ?.trim()
      .replace(/^(?:doi:\s*|https?:\/\/(?:dx\.)?doi\.org\/)/i, "")
      .trim()
      .toLowerCase() || null
  );
}

function lookupPaper(db: Database, paper: AcademicPaper, doi: string | null) {
  const matches = db
    .query<
      { id: number; doi: string | null; deleted_at: string | null },
      [string, string, string | null]
    >(`
    SELECT id, doi, deleted_at FROM papers WHERE (source = ? AND external_id = ?) OR doi = ?
  `)
    .all(paper.source, paper.externalId, doi);

  if (matches.length > 1) {
    throw new Error(
      `Paper DOI and source ID identify different records: ${paper.source}/${paper.externalId}.`,
    );
  }

  const match = matches[0];

  if (match && match.deleted_at !== null) {
    throw new Error(`Paper ${match.id} was deleted and cannot be reused.`);
  }

  return match;
}

export function findPaper(db: Database, paper: AcademicPaper): number | null {
  return lookupPaper(db, paper, normalizeDoi(paper.doi))?.id ?? null;
}

export function savePaper(
  db: Database,
  paper: AcademicPaper,
  authors: readonly string[],
  fields: AbstractionFields,
): number {
  const doi = normalizeDoi(paper.doi);
  return db
    .transaction(() => {
      const existing = lookupPaper(db, paper, doi);

      if (existing) {
        if (existing.doi === null && doi !== null) {
          db.query("UPDATE papers SET doi = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(
            doi,
            existing.id,
          );
        }

        return existing.id;
      }

      const inserted = db
        .query(`
      INSERT INTO papers (source, external_id, doi, title, publication_year, venue, url, pdf_url)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
        .run(
          paper.source,
          paper.externalId,
          doi,
          paper.title,
          paper.year,
          paper.venue,
          paper.url,
          paper.pdfUrl,
        );
      const paperId = Number(inserted.lastInsertRowid);

      if (authors.length) {
        const insertAuthor = db.query(
          "INSERT INTO paper_authors (paper_id, author_name, author_order) VALUES (?, ?, ?)",
        );
        for (const [index, name] of authors.entries()) {
          insertAuthor.run(paperId, name, index + 1);
        }
      }

      db.query(`
      INSERT INTO abstractions (paper_id, original_text, background, objective, methodology,
        results, conclusion, keywords, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `).run(
        paperId,
        paper.abstract,
        fields.background,
        fields.objective,
        fields.methodology,
        fields.results,
        fields.conclusion,
        fields.keywords,
      );
      return paperId;
    })
    .immediate();
}

export function saveAnalysis(
  db: Database,
  runId: number,
  paperId: number,
  abstractionId: number,
  assessment: TopicAssessment,
): number {
  return db.transaction(() => {
    const analysis = db
      .query(`
      INSERT INTO paper_analyses (run_id, paper_id, abstraction_id, relevance_score, evidence_coverage,
        relevance, reason, recommendation)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `)
      .run(
        runId,
        paperId,
        abstractionId,
        assessment.relevanceScore,
        assessment.evidenceCoverage,
        assessment.relevance,
        assessment.reason,
        assessment.recommendation,
      );
    const analysisId = Number(analysis.lastInsertRowid);
    const insertAspect = db.query(`
      INSERT INTO aspect_analyses (analysis_id, aspect, score, status, title_requirement, abstract_coverage)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const insertEvidence = db.query(`
      INSERT INTO aspect_evidences (aspect_analysis_id, sentence_id, quote) VALUES (?, ?, ?)
    `);

    for (const aspect of ["focus", "object", "method", "context"] as const) {
      const score = assessment[`${aspect}Score`];
      const sentenceId = assessment[`${aspect}EvidenceId`];
      const quote = assessment[`${aspect}Evidence`];
      const row = insertAspect.run(
        analysisId,
        aspect,
        score,
        assessment[`${aspect}Status`],
        assessment[`${aspect}Requirement`],
        assessment[`${aspect}Coverage`],
      );

      if (score !== null) {
        if (sentenceId === null || quote === null)
          throw new Error(`Missing evidence for scored ${aspect}.`);

        insertEvidence.run(Number(row.lastInsertRowid), sentenceId, quote);
      } else if (sentenceId !== null || quote !== null) {
        throw new Error(`Unexpected evidence for unscored ${aspect}.`);
      }
    }

    return analysisId;
  })();
}
