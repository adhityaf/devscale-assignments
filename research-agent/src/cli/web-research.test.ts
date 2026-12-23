import { expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beginResearch, openWorkspace, savePaper } from "../db/academic.ts";
import {
  exportRun,
  listRankedPapers,
  listResearchGaps,
  listRuns,
  openSavedWorkspace,
  readPaperDetail,
  readResearchOptions,
  resetWorkspace,
  workspaceTree,
} from "./research-workspace.ts";

const entry = fileURLToPath(new URL("./web-research.ts", import.meta.url));
const agentEntry = fileURLToPath(new URL("./agent/index.ts", import.meta.url));
const noCredentials = { PATH: Bun.env.PATH, LOG_LEVEL: "silent" };

function runCli(...args: string[]) {
  return Bun.spawnSync([process.execPath, "--no-env-file", entry, ...args], {
    env: noCredentials,
    stderr: "pipe",
  });
}

test("missing or oversized topics fail with usage before contacting the gateway", () => {
  for (const topic of ["  ", "x".repeat(1_001)]) {
    const result = runCli("run", topic);
    expect(result.exitCode).toBe(1);
    expect(result.stderr.toString()).toContain(
      "Research topic must contain 1 to 1,000 characters.",
    );
    expect(result.stderr.toString()).toContain("bun run research");
  }
});

test("research help works without provider credentials", () => {
  const result = runCli("run", "--help");
  expect(result.exitCode).toBe(0);
  expect(result.stdout.toString()).toContain('bun run research "<title>" --workspace');
});

test("agent research help does not open the legacy database or need gateway credentials", () => {
  const root = mkdtempSync(join(tmpdir(), "academic-cli-"));
  try {
    const db = join(root, "legacy.sqlite");
    const result = Bun.spawnSync(
      [process.execPath, "--no-env-file", agentEntry, "research", "--help"],
      {
        env: { ...noCredentials, DB_PATH: db },
        stderr: "pipe",
      },
    );
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString()).toContain('bun run research "<title>" --workspace');
    expect(existsSync(db)).toBe(false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("eval rejects unexpected arguments before starting research", () => {
  const result = runCli("eval", "unexpected");
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toContain("bun run eval");
});

test("noninteractive research needs an explicit workspace and approval", () => {
  const temp = mkdtempSync(join(tmpdir(), "academic-cli-"));
  const root = join(temp, "research");
  try {
    const missingRoot = runCli("run", "Climate adaptation", "--yes");
    expect(missingRoot.stderr.toString()).toContain("--workspace is required");

    const missingApproval = runCli("run", "Climate adaptation", "--workspace", root, "--pdf");
    expect(missingApproval.exitCode).toBe(1);
    expect(missingApproval.stderr.toString()).toContain("--yes");
    expect(existsSync(root)).toBe(false);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("invalid flags and values fail before creating the selected workspace", () => {
  const temp = mkdtempSync(join(tmpdir(), "academic-cli-"));
  const root = join(temp, "research");
  try {
    for (const [flags, message] of [
      [["--limit", "21"], "Paper limit must be an integer from 1 to 20"],
      [["--language", "fr"], "Language must be id or en"],
      [["--year-from", "2025", "--year-to", "2024"], "Start year must not exceed end year"],
      [["--year-to", "20e2"], "End year must be a four-digit year"],
      [["--unknown"], "Unknown option: --unknown"],
      [["--limit"], "--limit needs a value"],
      [["--limit", "3", "--limit", "4"], "Repeated option: --limit"],
    ] as const) {
      const result = runCli("run", "Climate adaptation", "--workspace", root, "--yes", ...flags);
      expect(result.exitCode).toBe(1);
      expect(result.stderr.toString()).toContain(message);
      expect(existsSync(root)).toBe(false);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("declining the interactive confirmation does not write to the selected workspace", async () => {
  const temp = mkdtempSync(join(tmpdir(), "academic-cli-"));
  const root = join(temp, "research");
  let output = "";
  const child = Bun.spawn(
    [process.execPath, "--no-env-file", entry, "run", "Adaptation", "--workspace", root, "--pdf"],
    {
      env: noCredentials,
      timeout: 3_000,
      terminal: {
        cols: 100,
        data(terminal, bytes) {
          const waiting = !output.includes("Run research and save results");
          output += Buffer.from(bytes).toString("utf8");

          if (waiting && output.includes("Run research and save results")) terminal.write("\r");
        },
      },
    },
  );
  try {
    expect(await child.exited).toBe(0);
    expect(output).toContain("Download open-access PDFs: yes");
    expect(output).toContain("No changes made.");
    expect(existsSync(root)).toBe(false);
  } finally {
    child.terminal?.close();
    rmSync(temp, { recursive: true, force: true });
  }
});

test("the workspace tree reflects real files without exposing private storage or following links", async () => {
  const root = mkdtempSync(join(tmpdir(), "academic-cli-"));
  try {
    mkdirSync(join(root, ".research"));
    mkdirSync(join(root, "reports"));
    writeFileSync(join(root, ".research", "private.sqlite"), "");
    writeFileSync(join(root, "reports", "run-1.md"), "");
    writeFileSync(join(root, "readme.txt"), "");
    symlinkSync(join(root, ".research"), join(root, "shortcut"));
    expect(await workspaceTree(root)).toBe(
      `${root}\n├── reports/\n│   └── run-1.md\n└── readme.txt`,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
test("reset clears all research data and files in a workspace but keeps unrelated files", async () => {
  const root = mkdtempSync(join(tmpdir(), "academic-cli-"));
  const db = openWorkspace(root);
  try {
    beginResearch(
      db,
      {
        title: "Urban flood adaptation",
        limit: 5,
        yearFrom: 2020,
        yearTo: null,
        language: "en",
        downloadPdf: true,
      },
      "discovery",
      "fixture",
    );
    savePaper(
      db,
      {
        source: "fixture",
        externalId: "paper-1",
        doi: null,
        title: "Flood study",
        year: 2023,
        venue: null,
        url: "https://example.org/paper",
        pdfUrl: null,
        abstract: "We studied flooding.",
      },
      [],
      {
        background: null,
        objective: null,
        methodology: null,
        results: null,
        conclusion: null,
        keywords: null,
      },
    );
    mkdirSync(join(root, "output"));
    mkdirSync(join(root, "papers"));
    writeFileSync(join(root, "output", "report.md"), "report");
    writeFileSync(join(root, "papers", "paper-1.pdf"), "pdf");
    writeFileSync(join(root, "research-run-1.csv"), "csv");
    writeFileSync(join(root, "notes.md"), "keep");
  } finally {
    db.close();
  }

  try {
    expect(await resetWorkspace(root)).toEqual({ runs: 1, papers: 1, files: 3 });
    expect(existsSync(join(root, "output"))).toBe(false);
    expect(existsSync(join(root, "papers"))).toBe(false);
    expect(existsSync(join(root, "research-run-1.csv"))).toBe(false);
    expect(existsSync(join(root, "notes.md"))).toBe(true);
    const reopened = openSavedWorkspace(root);
    try {
      expect(listRuns(reopened)).toEqual([]);
      expect(reopened.query("SELECT count(*) n FROM papers").get()).toEqual({ n: 0 });
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("reset CLI requires a workspace and clears it with --yes", () => {
  const temp = mkdtempSync(join(tmpdir(), "academic-cli-"));
  const root = join(temp, "research");
  try {
    const missing = runCli("run", "--reset", "--yes");
    expect(missing.exitCode).toBe(1);
    expect(missing.stderr.toString()).toContain("--workspace is required");

    mkdirSync(root);
    const db = openWorkspace(root);
    beginResearch(
      db,
      {
        title: "Urban flood adaptation",
        limit: 5,
        yearFrom: null,
        yearTo: null,
        language: "en",
        downloadPdf: false,
      },
      "discovery",
      "fixture",
    );
    db.close();
    mkdirSync(join(root, "output"));
    writeFileSync(join(root, "output", "report.md"), "report");

    const result = runCli("run", "--reset", "--workspace", root, "--yes");
    expect(result.exitCode).toBe(0);
    expect(result.stdout.toString()).toContain("Deleted 1 runs, 0 papers and 1 files.");
    expect(existsSync(join(root, "output"))).toBe(false);
    const reopened = openSavedWorkspace(root);
    try {
      expect(listRuns(reopened)).toEqual([]);
    } finally {
      reopened.close();
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("a reopened workspace uses persisted runs, ranks unscored papers last, and exports on demand", async () => {
  const root = mkdtempSync(join(tmpdir(), "academic-cli-"));
  const db = openWorkspace(root);
  try {
    const options = {
      title: "Urban flood adaptation",
      limit: 6,
      yearFrom: 2020,
      yearTo: null,
      language: "id",
      downloadPdf: true,
    } as const;
    const firstRun = beginResearch(db, options, "discovery", "fixture");
    const secondOptions = { ...options, limit: 3, downloadPdf: false };
    const secondRun = beginResearch(db, secondOptions, "reanalyze", "fixture");
    const title = '=Coastal {"flood"} & rivers';
    const fields = {
      background: null,
      objective: null,
      methodology: null,
      results: null,
      conclusion: null,
      keywords: null,
    };
    const paper = {
      source: "fixture",
      externalId: "relevant",
      doi: null,
      title,
      year: 2023,
      venue: "Coasts",
      url: "https://example.org/paper",
      pdfUrl: null,
      abstract: "This was a field trial.",
    };
    const relevant = savePaper(db, paper, ["J. Doe", "A. Chan"], fields);
    const unscored = savePaper(
      db,
      { ...paper, externalId: "unscored", title: "Unscored paper" },
      [],
      fields,
    );
    const old = savePaper(db, { ...paper, externalId: "old", title: "Deleted paper" }, [], fields);
    db.run("UPDATE papers SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?", [old]);
    for (const [id, score, relevance] of [
      [unscored, null, "insufficient_information"],
      [relevant, 0.75, "relevant"],
      [old, 1, "relevant"],
    ] as const) {
      db.run(
        `INSERT INTO paper_analyses (run_id, paper_id, abstraction_id, relevance_score,
          evidence_coverage, relevance, reason, recommendation)
        SELECT ?, ?, id, ?, 0.7, ?, 'Compared methods', 'Use the field trials'
        FROM abstractions WHERE paper_id = ?`,
        [secondRun, id, score, relevance, id],
      );
    }
    db.run(
      `INSERT INTO research_gaps (run_id, aspect, title, description, recommendation)
         VALUES (?, 'method', 'No validation', 'No external validation', 'Use a field trial')`,
      [secondRun],
    );

    using reopened = openSavedWorkspace(root);
    expect(
      listRuns(reopened).map(({ id, limit, downloadPdf }) => [id, limit, downloadPdf]),
    ).toEqual([
      [secondRun, 3, 0],
      [firstRun, 6, 1],
    ]);
    expect(readResearchOptions(reopened)).toEqual(secondOptions);
    expect(listRankedPapers(reopened, secondRun).map(({ id }) => id)).toEqual([relevant, unscored]);
    expect(listResearchGaps(reopened, firstRun)).toEqual([]);
    expect(listResearchGaps(reopened, secondRun)).toContainEqual({
      aspect: "method",
      title: "No validation",
      description: "No external validation",
      recommendation: "Use a field trial",
    });
    expect(readPaperDetail(reopened, relevant, secondRun)?.authors.map(({ name }) => name)).toEqual(
      ["J. Doe", "A. Chan"],
    );
    expect(readPaperDetail(reopened, relevant, firstRun)?.paper.relevance).toBeNull();

    expect(existsSync(join(root, `research-run-${secondRun}.csv`))).toBe(false);
    const csv = await exportRun(reopened, root, secondRun, "csv");
    expect(await Bun.file(csv).text()).toContain(
      `,"'=Coastal {""flood""} & rivers","J. Doe; A. Chan",2023,`,
    );
    await expect(exportRun(reopened, root, secondRun, "csv")).rejects.toThrow(
      "Export already exists",
    );
    const bib = await exportRun(reopened, root, secondRun, "bib");
    expect(await Bun.file(bib).text()).toContain(
      String.raw`title = {=Coastal \{"flood"\} \& rivers}`,
    );
    expect(await Bun.file(bib).text()).toContain("author = {J. Doe and A. Chan}");
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
