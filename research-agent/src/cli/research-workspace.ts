import { lstatSync } from "node:fs";
import { readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { openWorkspace, type Database, type ResearchOptions } from "../db/academic.ts";

export type ResetResult = { runs: number; papers: number; files: number };

export type RunKind = "discovery" | "reanalyze" | "gap_analysis";

type Paper = {
  id: number;
  title: string;
  year: number | null;
  venue: string | null;
  doi: string | null;
  url: string;
};

type RankedPaper = Paper & {
  score: number | null;
  coverage: number;
  relevance: string;
};

export type SavedRun = {
  id: number;
  kind: RunKind;
  status: string;
  title: string;
  limit: number;
  yearFrom: number | null;
  yearTo: number | null;
  language: ResearchOptions["language"];
  downloadPdf: 0 | 1;
  started: string;
  completed: string | null;
  reportPath: string | null;
  traceId: string | null;
  error: string | null;
};

export function terminalText(value: string | number) {
  return stripVTControlCharacters(String(value)).replace(/\p{Cc}+/gu, " ");
}

async function countFiles(path: string): Promise<number> {
  let count = 0;

  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (entry.isDirectory()) count += await countFiles(join(path, entry.name));
    else if (entry.isFile()) count++;
  }

  return count;
}

export async function resetWorkspace(root: string): Promise<ResetResult> {
  if (!workspaceDatabase(root)) throw new Error("No research workspace found there.");

  const folders = (["papers", "output"] as const).map((name) => {
    const path = join(root, name);
    const entry = lstatSync(path, { throwIfNoEntry: false });

    if (entry && !entry.isDirectory()) {
      throw new Error(`Workspace ${name} must be a directory, not a symlink.`);
    }

    return path;
  });
  const db = openWorkspace(root);
  try {
    const runs = db.query<{ n: number }, []>("SELECT count(*) AS n FROM research_runs").get()!.n;
    const papers = db.query<{ n: number }, []>("SELECT count(*) AS n FROM papers").get()!.n;
    let files = 0;
    for (const folder of folders) {
      if (lstatSync(folder, { throwIfNoEntry: false })) files += await countFiles(folder);
    }

    const exports = (await readdir(root)).filter((name) =>
      /^research-run-\d+\.(?:csv|bib)$/.test(name),
    );
    files += exports.length;
    db.transaction(() => {
      db.run("DELETE FROM aspect_evidences");
      db.run("DELETE FROM aspect_analyses");
      db.run("DELETE FROM paper_analyses");
      db.run("DELETE FROM research_gaps");
      db.run("DELETE FROM research_queries");
      db.run("DELETE FROM research_runs");
      db.run("DELETE FROM abstractions");
      db.run("DELETE FROM paper_authors");
      db.run("DELETE FROM papers");
      db.run("DELETE FROM research");

      if (
        db
          .query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'")
          .get()
      ) {
        db.run("DELETE FROM sqlite_sequence WHERE name = 'abstractions'");
      }
    }).immediate();
    for (const folder of folders) await rm(folder, { recursive: true, force: true });

    for (const name of exports) await rm(join(root, name), { force: true });

    return { runs, papers, files };
  } finally {
    db.close();
  }
}

export function workspaceDatabase(root: string): string | null {
  const directory = lstatSync(root, { throwIfNoEntry: false });

  if (!directory) return null;

  if (!directory.isDirectory())
    throw new Error("Workspace must be a directory, not a symlink or file.");

  const internalPath = join(root, ".research");
  const internal = lstatSync(internalPath, { throwIfNoEntry: false });

  if (!internal) return null;

  if (!internal.isDirectory()) throw new Error("Workspace .research must be a real directory.");

  const databasePath = join(internalPath, "research.sqlite");
  const database = lstatSync(databasePath, { throwIfNoEntry: false });

  if (!database) return null;

  if (!database.isFile()) throw new Error("Workspace database must be a regular file.");

  return databasePath;
}

export function openSavedWorkspace(root: string) {
  return openWorkspace(root, { readonly: true });
}

export function listRuns(db: Database) {
  return db
    .query<SavedRun, []>(`
    SELECT rr.id, rr.run_type AS kind, rr.status, rr.research_title AS title, rr.paper_limit AS 'limit',
           rr.year_from AS yearFrom, rr.year_to AS yearTo, rr.language, rr.download_pdf AS downloadPdf,
           rr.started_at AS started, rr.completed_at AS completed, rr.report_path AS reportPath,
           rr.trace_id AS traceId, rr.error_message AS error
    FROM research_runs rr JOIN research r ON r.id = rr.research_id AND r.deleted_at IS NULL
    ORDER BY rr.id DESC
  `)
    .all();
}

export function readResearchOptions(db: Database) {
  const row = db
    .query<Omit<ResearchOptions, "downloadPdf"> & { downloadPdf: 0 | 1 }, []>(`
    SELECT title, paper_limit AS 'limit', year_from AS yearFrom, year_to AS yearTo,
           language, download_pdf AS downloadPdf
    FROM research r WHERE r.deleted_at IS NULL
    ORDER BY (SELECT MAX(rr.id) FROM research_runs rr WHERE rr.research_id = r.id) DESC, r.id DESC
    LIMIT 1
  `)
    .get();
  return row && { ...row, downloadPdf: row.downloadPdf === 1 };
}

export function listPapers(db: Database) {
  return db
    .query<Paper, []>(`
    SELECT id, title, publication_year AS year, venue, doi, url
    FROM papers WHERE deleted_at IS NULL ORDER BY title COLLATE NOCASE, id
  `)
    .all();
}

export function hasPapers(db: Database) {
  return db.query("SELECT 1 FROM papers WHERE deleted_at IS NULL LIMIT 1").get() !== null;
}

export function listRankedPapers(db: Database, runId: number) {
  return db
    .query<RankedPaper, [number]>(`
    SELECT p.id, p.title, p.publication_year AS year, p.venue, p.doi, p.url,
           a.relevance_score AS score, a.evidence_coverage AS coverage, a.relevance
    FROM paper_analyses a JOIN papers p ON p.id = a.paper_id AND p.deleted_at IS NULL
    WHERE a.run_id = ?
    ORDER BY a.relevance_score DESC NULLS LAST, a.evidence_coverage DESC, p.id
  `)
    .all(runId);
}

export function listResearchGaps(db: Database, runId: number) {
  return db
    .query<
      { aspect: string; title: string; description: string; recommendation: string },
      [number]
    >(`
    SELECT aspect, title, description, recommendation FROM research_gaps WHERE run_id = ? ORDER BY id
  `)
    .all(runId);
}

export function readPaperDetail(db: Database, paperId: number, runId: number | null) {
  const paper = db
    .query<
      {
        title: string;
        source: string;
        doi: string | null;
        year: number | null;
        venue: string | null;
        publisher: string | null;
        url: string;
        pdfUrl: string | null;
        pdfPath: string | null;
        citations: number | null;
        analysisId: number | null;
        score: number | null;
        coverage: number | null;
        relevance: string | null;
        reason: string | null;
        recommendation: string | null;
        abstract: string | null;
        background: string | null;
        objective: string | null;
        methodology: string | null;
        results: string | null;
        conclusion: string | null;
        keywords: string | null;
      },
      [number | null, number]
    >(`
    SELECT p.title, p.source, p.doi, p.publication_year AS year, p.venue, p.publisher, p.url,
           p.pdf_url AS pdfUrl, p.pdf_path AS pdfPath, p.citation_count AS citations,
           a.id AS analysisId, a.relevance_score AS score, a.evidence_coverage AS coverage,
           a.relevance, a.reason, a.recommendation,
           ab.original_text AS abstract, ab.background, ab.objective, ab.methodology,
           ab.results, ab.conclusion, ab.keywords
    FROM papers p
    LEFT JOIN paper_analyses a ON a.paper_id = p.id AND a.run_id = ?1
    LEFT JOIN abstractions ab ON ab.deleted_at IS NULL AND ab.id = COALESCE(a.abstraction_id, (
      SELECT id FROM abstractions WHERE paper_id = p.id AND deleted_at IS NULL ORDER BY id DESC LIMIT 1
    ))
    WHERE p.id = ?2 AND p.deleted_at IS NULL
  `)
    .get(runId, paperId);

  if (!paper) return null;

  const authors = db
    .query<{ name: string; affiliation: string | null }, [number]>(`
    SELECT author_name AS name, affiliation FROM paper_authors WHERE paper_id = ? ORDER BY author_order, id
  `)
    .all(paperId);
  const aspects =
    paper.analysisId === null
      ? []
      : db
          .query<
            {
              aspect: string;
              score: number | null;
              status: string;
              requirement: string | null;
              coverage: string | null;
              sentenceId: number | null;
              quote: string | null;
            },
            [number]
          >(`
    SELECT a.aspect, a.score, a.status, a.title_requirement AS requirement,
           a.abstract_coverage AS coverage, e.sentence_id AS sentenceId, e.quote
    FROM aspect_analyses a LEFT JOIN aspect_evidences e ON e.aspect_analysis_id = a.id
    WHERE a.analysis_id = ? ORDER BY a.id, e.id
  `)
          .all(paper.analysisId);
  return { paper, authors, aspects };
}

export async function workspaceTree(root: string) {
  const lines = [terminalText(root)];
  async function walk(path: string, indent: string) {
    const entries = (await readdir(path, { withFileTypes: true }))
      .filter((entry) => entry.name !== ".research" && (entry.isDirectory() || entry.isFile()))
      .sort(
        (a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name),
      );
    for (const [index, entry] of entries.entries()) {
      const last = index === entries.length - 1;
      const directory = entry.isDirectory();
      lines.push(
        `${indent}${last ? "└── " : "├── "}${terminalText(entry.name)}${directory ? "/" : ""}`,
      );

      if (directory) await walk(join(path, entry.name), `${indent}${last ? "    " : "│   "}`);
    }
  }

  await walk(root, "");
  return lines.join("\n");
}

function csvCell(value: string | number | null) {
  if (typeof value !== "string") return value === null ? "" : String(value);

  const safe = value.replaceAll("\0", "");
  const text = /^\s*[=+\-@]/u.test(safe) ? `'${safe}` : safe;
  return `"${text.replaceAll('"', '""')}"`;
}

const bibTeXEscapes: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "{": "\\{",
  "}": "\\}",
  "%": "\\%",
  "&": "\\&",
  "#": "\\#",
  _: "\\_",
  $: "\\$",
  "^": "\\textasciicircum{}",
  "~": "\\textasciitilde{}",
};

function bibTeXField(value: string | number) {
  return terminalText(value).replace(/[\\{}%&#_$^~]/gu, (character) => bibTeXEscapes[character]!);
}

export async function exportRun(db: Database, root: string, runId: number, format: "csv" | "bib") {
  const papers = listRankedPapers(db, runId);

  if (!papers.length) throw new Error("This run has no analyzed papers to export.");

  const authors = new Map<number, string[]>();
  for (const { paperId, name } of db
    .query<{ paperId: number; name: string }, [number]>(`
    SELECT p.paper_id AS paperId, p.author_name AS name
    FROM paper_authors p JOIN paper_analyses a ON a.paper_id = p.paper_id AND a.run_id = ?
    ORDER BY p.paper_id, p.author_order, p.id
  `)
    .all(runId)) {
    const names = authors.get(paperId);

    if (names) names.push(name);
    else authors.set(paperId, [name]);
  }

  const lines =
    format === "csv"
      ? ["id,title,authors,year,venue,doi,url,relevance_score,evidence_coverage,relevance"]
      : [];
  for (const paper of papers) {
    const names = authors.get(paper.id);

    if (format === "csv") {
      lines.push(
        [
          paper.id,
          paper.title,
          names?.join("; ") ?? null,
          paper.year,
          paper.venue,
          paper.doi,
          paper.url,
          paper.score,
          paper.coverage,
          paper.relevance,
        ]
          .map(csvCell)
          .join(","),
      );
    } else {
      const fields = [
        ["title", paper.title],
        ["author", names?.join(" and ") ?? null],
        ["year", paper.year],
        ["howpublished", paper.venue],
        ["doi", paper.doi],
        ["url", paper.url],
      ] as const;
      const body = fields.flatMap(([key, value]) =>
        value === null ? [] : [`  ${key} = {${bibTeXField(value)}}`],
      );
      lines.push(`@misc{paper${paper.id},\n${body.join(",\n")}\n}\n`);
    }
  }

  const path = join(root, `research-run-${runId}.${format}`);
  try {
    await writeFile(
      path,
      `${lines.join(format === "csv" ? "\r\n" : "\n")}${format === "csv" ? "\r\n" : ""}`,
      {
        encoding: "utf8",
        flag: "wx",
        mode: 0o600,
      },
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(`Export already exists: ${path}`, { cause: error });
    }

    throw error;
  }
  return path;
}
