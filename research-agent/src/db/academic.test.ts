import { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TopicAssessment } from "../domain/topic-scoring.ts";
import {
  type AcademicPaper,
  type ResearchOptions,
  beginResearch,
  findPaper,
  openWorkspace,
  saveAnalysis,
  savePaper,
} from "./academic.ts";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "academic-db-"));
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

const options: ResearchOptions = {
  title: "Simulation of municipal flood risks",
  limit: 5,
  yearFrom: 2020,
  yearTo: null,
  language: "en",
  downloadPdf: false,
};
const paper: AcademicPaper = {
  source: "openalex",
  externalId: "W42",
  doi: "  HTTPS://doi.org/10.1234/Flood42  ",
  title: "A flood study",
  year: 2024,
  venue: null,
  url: "https://example.org/flood",
  pdfUrl: null,
  abstract: "We simulated flood risks with municipal data.",
};
const fields = {
  background: null,
  objective: "Study flood risks",
  methodology: null,
  results: null,
  conclusion: null,
  keywords: null,
};
const assessment: TopicAssessment = {
  relevanceScore: 1,
  evidenceCoverage: 1,
  relevance: "relevant",
  reason: "Matches the focus.",
  recommendation: "Read the methods.",
  focusScore: 1,
  focusRequirement: "Flood risks",
  focusCoverage: "Simulated flood risks",
  focusEvidenceId: 1,
  focusEvidence: paper.abstract,
  focusStatus: "match",
  objectScore: null,
  objectRequirement: null,
  objectCoverage: null,
  objectEvidenceId: null,
  objectEvidence: null,
  objectStatus: "not_applicable",
  methodScore: null,
  methodRequirement: null,
  methodCoverage: null,
  methodEvidenceId: null,
  methodEvidence: null,
  methodStatus: "not_applicable",
  contextScore: null,
  contextRequirement: null,
  contextCoverage: null,
  contextEvidenceId: null,
  contextEvidence: null,
  contextStatus: "not_applicable",
};

function createLegacyDatabase() {
  const dir = join(root, ".research");
  mkdirSync(dir);
  return new Database(join(dir, "research.sqlite"));
}

test("does not open the configured default database until legacy operations request it", () => {
  const path = join(root, "legacy-default.sqlite");
  const result = Bun.spawnSync({
    cmd: [
      process.execPath,
      "-e",
      `
        import { existsSync } from "node:fs";
        import { initializeDatabase } from "./sqlite.ts";
        import "./academic.ts";
        if (existsSync(Bun.env.DB_PATH)) throw new Error("Import opened the default database");
        initializeDatabase();
      `,
    ],
    cwd: import.meta.dir,
    env: { ...process.env, DB_PATH: path },
  });
  expect(result.stderr.toString()).toBe("");
  expect(result.exitCode).toBe(0);
  expect(existsSync(path)).toBe(true);
});

test("refuses an unknown schema version without changing its journal or version", () => {
  using newer = createLegacyDatabase();
  newer.run("PRAGMA user_version = 99");
  expect(() => openWorkspace(root)).toThrow(/Unsupported database schema version: 99/);
  expect(newer.query("PRAGMA user_version").get()).toEqual({ user_version: 99 });
  expect(newer.query("PRAGMA journal_mode").get()).toEqual({ journal_mode: "delete" });
});

function findAbstractionId(db: Database, paperId: number) {
  return db
    .query<{ id: number }, [number]>("SELECT id FROM abstractions WHERE paper_id = ?")
    .get(paperId)!.id;
}

test("upgrades legacy rows without losing their IDs or deletion state and reopens cleanly", () => {
  {
    using legacy = createLegacyDatabase();
    legacy.run(`
      CREATE TABLE abstractions (
        id INTEGER PRIMARY KEY AUTOINCREMENT, original_text TEXT, background TEXT, objective TEXT,
        methodology TEXT, results TEXT, conclusion TEXT, keywords TEXT, deleted_at TEXT, deleted_by TEXT
      );
      INSERT INTO abstractions (id, original_text, objective, deleted_at, deleted_by)
        VALUES (17, 'Archived abstract', 'Measure performance', '2025-01-01', 'owner');
    `);
  }
  {
    using db = openWorkspace(root);
    expect(db.query("PRAGMA journal_mode").get()).toEqual({ journal_mode: "wal" });
    expect(db.query("PRAGMA busy_timeout").get()).toEqual({ timeout: 5000 });
    expect(
      db
        .query(
          "SELECT id, original_text, objective, deleted_at, deleted_by, paper_id FROM abstractions",
        )
        .all(),
    ).toEqual([
      {
        id: 17,
        original_text: "Archived abstract",
        objective: "Measure performance",
        deleted_at: "2025-01-01",
        deleted_by: "owner",
        paper_id: null,
      },
    ]);
    const paperId = savePaper(db, paper, [], fields);
    expect(findAbstractionId(db, paperId)).toBe(18);
  }
  using reopened = openWorkspace(root);
  expect(reopened.query("PRAGMA user_version").get()).toEqual({ user_version: 1 });
  expect(reopened.query("SELECT id FROM abstractions ORDER BY id").values()).toEqual([[17], [18]]);
  expect(() => reopened.run("INSERT INTO abstractions (paper_id) VALUES (999)")).toThrow(
    /FOREIGN KEY/,
  );
});

test("rolls back a failed upgrade and later handles the oldest abstraction shape", () => {
  using legacy = createLegacyDatabase();
  legacy.run(`
    CREATE TABLE abstractions (
      id INTEGER PRIMARY KEY, background TEXT, objective TEXT, methodology TEXT,
      results TEXT, conclusion TEXT, keywords TEXT
    );
    INSERT INTO abstractions (id, objective) VALUES (9, 'Preserve me');
    CREATE INDEX aspect_evidences ON abstractions (objective);
  `);

  expect(() => openWorkspace(root)).toThrow(/aspect_evidences/);
  expect(legacy.query("PRAGMA user_version").get()).toEqual({ user_version: 0 });
  expect(legacy.query("SELECT * FROM abstractions WHERE id = 9").get()).toEqual({
    id: 9,
    background: null,
    objective: "Preserve me",
    methodology: null,
    results: null,
    conclusion: null,
    keywords: null,
  });
  expect(legacy.query("SELECT name FROM sqlite_schema WHERE name = 'research'").get()).toBeNull();

  legacy.run("DROP INDEX aspect_evidences");
  using db = openWorkspace(root);
  expect(
    db
      .query(
        "SELECT objective, original_text, deleted_at, deleted_by FROM abstractions WHERE id = 9",
      )
      .get(),
  ).toEqual({
    objective: "Preserve me",
    original_text: null,
    deleted_at: null,
    deleted_by: null,
  });
});

test("deduplicates normalized DOI and source IDs without duplicating authors or abstractions", () => {
  using db = openWorkspace(root);
  const paperId = savePaper(db, paper, ["Ada", "Lin"], fields);
  const crossSource = {
    ...paper,
    source: "crossref",
    externalId: "c42",
    doi: "doi:10.1234/FLOOD42",
  };
  expect(findPaper(db, crossSource)).toBe(paperId);
  expect(savePaper(db, crossSource, ["Duplicate"], fields)).toBe(paperId);
  expect(findPaper(db, { ...paper, doi: null })).toBe(paperId);
  expect(db.query("SELECT doi FROM papers").values()).toEqual([["10.1234/flood42"]]);
  expect(db.query("SELECT author_name FROM paper_authors ORDER BY author_order").values()).toEqual([
    ["Ada"],
    ["Lin"],
  ]);
  expect(db.query("SELECT original_text, objective FROM abstractions").values()).toEqual([
    [paper.abstract, fields.objective],
  ]);
  expect(() =>
    db.run(
      "INSERT INTO papers (source, external_id, doi, title, url) VALUES ('other', '1', '10.1234/flood42', 'Duplicate', 'url')",
    ),
  ).toThrow(/UNIQUE/);
  expect(() =>
    db.run(
      "INSERT INTO papers (source, external_id, doi, title, url) VALUES ('openalex', 'W42', NULL, 'Duplicate', 'url')",
    ),
  ).toThrow(/UNIQUE/);
  db.run("UPDATE papers SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", [paperId]);
  expect(() => findPaper(db, crossSource)).toThrow(/deleted/);
  expect(() => savePaper(db, paper, [], fields)).toThrow(/deleted/);
});

test("keeps independent weighted run snapshots for the same research title", () => {
  using db = openWorkspace(root);
  const first = beginResearch(db, options, "discovery", "model-a");
  const second = beginResearch(
    db,
    { ...options, limit: 9, downloadPdf: true },
    "reanalyze",
    "model-b",
  );
  expect(
    db
      .query(
        "SELECT research_id, run_type, paper_limit, download_pdf, model_id, focus_weight, object_weight, method_weight, context_weight, relevant_threshold, partial_threshold, minimum_coverage FROM research_runs ORDER BY id",
      )
      .values(),
  ).toEqual([
    [1, "discovery", 5, 0, "model-a", 35, 30, 20, 15, 0.75, 0.5, 0.6],
    [1, "reanalyze", 9, 1, "model-b", 35, 30, 20, 15, 0.75, 0.5, 0.6],
  ]);
  expect(() => db.run("UPDATE research_runs SET focus_weight = 90 WHERE id = ?", [first])).toThrow(
    /CHECK/,
  );
  expect(() =>
    db.run("UPDATE research_runs SET relevant_threshold = 0.25 WHERE id = ?", [second]),
  ).toThrow(/CHECK/);
});

test("persists flat evidence and rejects duplicates and cross-paper abstraction links", () => {
  using db = openWorkspace(root);
  const run = beginResearch(db, options, "discovery", "model");
  const first = savePaper(db, paper, [], fields);
  const second = savePaper(db, { ...paper, externalId: "W99", doi: null }, [], fields);
  const firstAbstraction = findAbstractionId(db, first);
  const secondAbstraction = findAbstractionId(db, second);

  expect(() => saveAnalysis(db, run, first, secondAbstraction, assessment)).toThrow(/FOREIGN KEY/);
  expect(() =>
    saveAnalysis(db, run, second, secondAbstraction, { ...assessment, focusEvidence: null }),
  ).toThrow(/evidence/);
  const analysis = saveAnalysis(db, run, first, firstAbstraction, assessment);
  expect(() => saveAnalysis(db, run, first, firstAbstraction, assessment)).toThrow(/UNIQUE/);

  expect(db.query("SELECT id, paper_id, abstraction_id FROM paper_analyses").values()).toEqual([
    [analysis, first, firstAbstraction],
  ]);
  expect(
    db
      .query(`
    SELECT a.aspect, a.score, a.status, a.title_requirement, a.abstract_coverage, e.sentence_id, e.quote
    FROM aspect_analyses a LEFT JOIN aspect_evidences e ON a.id = e.aspect_analysis_id
    WHERE a.analysis_id = ? ORDER BY a.id
  `)
      .values(analysis),
  ).toEqual([
    ["focus", 1, "match", "Flood risks", "Simulated flood risks", 1, paper.abstract],
    ["object", null, "not_applicable", null, null, null, null],
    ["method", null, "not_applicable", null, null, null, null],
    ["context", null, "not_applicable", null, null, null, null],
  ]);
  expect(() =>
    db.run(
      "INSERT INTO aspect_evidences (aspect_analysis_id, sentence_id, quote) VALUES (999, 1, 'orphan')",
    ),
  ).toThrow(/FOREIGN KEY/);

  const anotherRun = beginResearch(db, options, "reanalyze", "model");
  saveAnalysis(db, anotherRun, first, firstAbstraction, assessment);
  expect(
    db.query("SELECT run_id FROM paper_analyses WHERE paper_id = ? ORDER BY run_id").values(first),
  ).toEqual([[run], [anotherRun]]);
});

test("isolates workspace records, including identical paper source IDs", () => {
  const other = join(root, "other");
  mkdirSync(other);
  using first = openWorkspace(root);
  using second = openWorkspace(other);
  savePaper(first, paper, [], fields);
  expect(findPaper(second, paper)).toBeNull();
  savePaper(second, { ...paper, title: "Other workspace study" }, [], fields);
  expect(first.query("SELECT title FROM papers").values()).toEqual([[paper.title]]);
  expect(second.query("SELECT title FROM papers").values()).toEqual([["Other workspace study"]]);
});

test("reopens a workspace read-only without creating or upgrading databases", () => {
  const metadata = join(root, ".research");
  expect(() => openWorkspace(root, { readonly: true })).toThrow();
  expect(existsSync(metadata)).toBe(false);

  {
    using legacy = createLegacyDatabase();
    legacy.run(`
      CREATE TABLE abstractions (
        id INTEGER PRIMARY KEY, background TEXT, objective TEXT, methodology TEXT,
        results TEXT, conclusion TEXT, keywords TEXT
      )
    `);
    expect(() => openWorkspace(root, { readonly: true })).toThrow(/upgrade/);
    expect(legacy.query("PRAGMA user_version").get()).toEqual({ user_version: 0 });
  }

  {
    using writable = openWorkspace(root);
    savePaper(writable, paper, [], fields);
  }

  using readOnly = openWorkspace(root, { readonly: true });
  expect(readOnly.query("SELECT title FROM papers").values()).toEqual([[paper.title]]);
  expect(() => readOnly.run("UPDATE papers SET title = 'Tampered'")).toThrow(/readonly/);
});

test("rejects symlinked workspace metadata, database and journal sidecars", () => {
  const target = join(root, "other");
  mkdirSync(target);
  const alias = join(root, "alias");
  symlinkSync(target, alias, "dir");
  expect(() => openWorkspace(alias)).toThrow(/symlink/);
  expect(existsSync(join(target, ".research"))).toBe(false);

  const storage = join(root, ".research");
  symlinkSync(target, storage, "dir");
  expect(() => openWorkspace(root)).toThrow(/symlink/);
  expect(existsSync(join(target, "research.sqlite"))).toBe(false);
  rmSync(storage);
  mkdirSync(storage);

  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    const outside = join(target, `outside${suffix}`);
    const link = join(storage, `research.sqlite${suffix}`);
    symlinkSync(outside, link);
    expect(() => openWorkspace(root)).toThrow(/symlink/);
    expect(existsSync(outside)).toBe(false);
    rmSync(link);
  }
});
