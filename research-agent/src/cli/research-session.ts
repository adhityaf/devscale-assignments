import { cancel, confirm, log, note, select, text } from "@clack/prompts";
import { parseResearchTopic } from "../agent/web-research.ts";
import { publicationDateRange } from "../agent/tools/openalex.ts";
import type { Database, ResearchOptions } from "../db/academic.ts";
import { answer, Cancelled, errorMessage } from "./agent/context.ts";
import {
  defaults,
  checkYearRange,
  parseLimit,
  parseYear,
  validateWorkspace,
} from "./research-options.ts";
import {
  exportRun,
  hasPapers,
  listPapers,
  listRankedPapers,
  listResearchGaps,
  listRuns,
  openSavedWorkspace,
  readPaperDetail,
  readResearchOptions,
  resetWorkspace,
  terminalText,
  workspaceDatabase,
  workspaceTree,
  type RunKind,
  type SavedRun,
} from "./research-workspace.ts";

type Execute = (root: string, options: ResearchOptions, kind: RunKind) => Promise<number>;

const kindLabel = {
  discovery: "Literature discovery",
  reanalyze: "Reanalyze collection",
  gap_analysis: "Research gap analysis",
} satisfies Record<RunKind, string>;

function validation(check: () => unknown) {
  try {
    check();
    return undefined;
  } catch (error) {
    return errorMessage(error);
  }
}

export async function confirmRun(root: string, options: ResearchOptions, kind: RunKind) {
  note(
    [
      `Workspace: ${terminalText(root)}`,
      `Title: ${terminalText(options.title)}`,
      `Paper limit: ${options.limit}`,
      `Publication dates: ${publicationDateRange(options).from ?? "any"} – ${publicationDateRange(options).to ?? "any"}`,
      `Report language: ${options.language === "id" ? "Indonesian" : "English"}`,
      `Download open-access PDFs: ${options.downloadPdf ? "yes" : "no"}`,
    ].join("\n"),
    kindLabel[kind],
  );
  return answer(
    confirm({
      message: "Run research and save results to this workspace?",
      initialValue: false,
    }),
  );
}

export async function confirmReset(root: string) {
  note(
    [
      `Workspace: ${terminalText(root)}`,
      "This removes all runs, papers, abstracts, reports, PDFs and exports.",
      "The workspace directory and an empty database are kept.",
    ].join("\n"),
    "Delete all research",
  );
  return answer(
    confirm({
      message: "Delete all research in this workspace?",
      initialValue: false,
    }),
  );
}

async function askTitle(initialValue: string) {
  return parseResearchTopic(
    await answer(
      text({
        message: "Research title",
        initialValue: terminalText(initialValue),
        validate: (value) => validation(() => parseResearchTopic(value ?? "")),
      }),
    ),
  );
}

async function askYear(
  label: "Start year" | "End year",
  initial: number | null,
  from: number | null = null,
) {
  const value = (
    await answer(
      text({
        message: `${label} (empty for no bound)`,
        initialValue: initial === null ? "" : String(initial).padStart(4, "0"),
        validate: (input) =>
          validation(() => {
            const year = input?.trim() ? parseYear(input.trim(), label) : null;
            checkYearRange(from, year);
          }),
      }),
    )
  ).trim();
  return value ? parseYear(value, label) : null;
}

async function askOptions(initial: ResearchOptions): Promise<ResearchOptions> {
  const title = await askTitle(initial.title);
  const limit = parseLimit(
    (
      await answer(
        text({
          message: "Maximum number of papers (1–20)",
          initialValue: String(initial.limit),
          validate: (value) => validation(() => parseLimit(value?.trim() ?? "")),
        }),
      )
    ).trim(),
  );
  const yearFrom = await askYear("Start year", initial.yearFrom);
  const yearTo = await askYear("End year", initial.yearTo, yearFrom);
  const language = await answer(
    select<ResearchOptions["language"]>({
      message: "Report language",
      initialValue: initial.language,
      options: [
        { value: "en", label: "English" },
        { value: "id", label: "Indonesian" },
      ],
    }),
  );
  const downloadPdf = await answer(
    confirm({
      message: "Download available open-access PDFs?",
      initialValue: initial.downloadPdf,
    }),
  );
  return { title, limit, yearFrom, yearTo, language, downloadPdf };
}

async function selectWorkspace() {
  const action = await answer(
    select({
      message: "Academic research",
      options: [
        { value: "open", label: "Open an existing workspace" },
        { value: "new", label: "Choose a location for a new workspace" },
        { value: "back", label: "Back" },
      ],
    }),
  );

  if (action === "back") return null;

  return promptWorkspacePath(action === "open" ? "open" : "new");
}

export async function promptWorkspacePath(action?: "open" | "new") {
  let message = "Workspace directory";

  if (action === "open") message = "Existing workspace directory";

  if (action === "new") message = "New workspace directory";

  const path = await answer(
    text({
      message,
      placeholder: "./my-research",
      validate: (value) =>
        validation(() => {
          const path = validateWorkspace(value?.trim() ?? "");
          const existing = workspaceDatabase(path);

          if (action === "open" && !existing) throw new Error("No research workspace found there.");

          if (action === "new" && existing)
            throw new Error("Workspace already exists. Use Open instead (Ctrl+C to cancel).");
        }),
    }),
  );
  return validateWorkspace(path.trim());
}

function percent(value: number | null) {
  return value === null ? "unscored" : `${Math.round(value * 100)}%`;
}

function paperLabel(title: string, year: number | null) {
  return `${terminalText(title)}${year === null ? "" : ` (${year})`}`;
}

function lines(fields: readonly (readonly [string, string | number | null])[]) {
  return fields.flatMap(([label, value]) =>
    value === null || value === "" ? [] : [`${label}: ${terminalText(value)}`],
  );
}

function showPaper(db: Database, paperId: number, runId: number | null) {
  const detail = readPaperDetail(db, paperId, runId);

  if (!detail) {
    log.info("Paper is no longer available.");
    return;
  }

  const { paper, authors, aspects } = detail;
  note(
    lines([
      [
        "Authors",
        authors
          .map(({ name, affiliation }) => (affiliation ? `${name} (${affiliation})` : name))
          .join("; "),
      ],
      ["Year", paper.year],
      ["Venue", paper.venue],
      ["Publisher", paper.publisher],
      ["Source", paper.source],
      ["Citations", paper.citations],
      ["DOI", paper.doi],
      ["URL", paper.url],
      ["PDF source", paper.pdfUrl],
      ["Saved PDF", paper.pdfPath],
      ["Abstract", paper.abstract],
      ["Background", paper.background],
      ["Objective", paper.objective],
      ["Methodology", paper.methodology],
      ["Results", paper.results],
      ["Conclusion", paper.conclusion],
      ["Keywords", paper.keywords],
    ]).join("\n"),
    terminalText(paper.title),
  );

  if (!paper.relevance) return;

  const assessment = lines([
    ["Relevance", `${paper.relevance.replaceAll("_", " ")} (${percent(paper.score)})`],
    ["Evidence coverage", percent(paper.coverage)],
    ["Reason", paper.reason],
    ["Recommendation", paper.recommendation],
  ]);
  for (const aspect of aspects) {
    assessment.push(
      "",
      `${terminalText(aspect.aspect)}: ${terminalText(aspect.status).replaceAll("_", " ")} (${percent(aspect.score)})`,
      ...lines([
        ["Title requirement", aspect.requirement],
        ["Abstract coverage", aspect.coverage],
        [
          aspect.sentenceId === null ? "Evidence" : `Evidence (sentence ${aspect.sentenceId})`,
          aspect.quote,
        ],
      ]),
    );
  }
  note(assessment.join("\n"), `Assessment from run #${runId}`);
}

async function browsePapers(db: Database, runId: number | null, ranked: boolean) {
  const choices =
    ranked && runId !== null
      ? listRankedPapers(db, runId).map((paper, index) => ({
          value: paper.id,
          label: `${index + 1}. ${paperLabel(paper.title, paper.year)}`,
          hint: `${percent(paper.score)} relevance · ${percent(paper.coverage)} evidence`,
        }))
      : listPapers(db).map((paper) => ({
          value: paper.id,
          label: paperLabel(paper.title, paper.year),
          hint: terminalText(paper.venue ?? ""),
        }));

  if (!choices.length) {
    log.info(ranked ? "No ranked papers for this run yet." : "No papers in this workspace yet.");
    return;
  }

  while (true) {
    const paperId = await answer(
      select({
        message: ranked ? `Paper ranking · run #${runId}` : "Paper collection",
        options: [{ value: 0, label: "Back" }, ...choices],
        initialValue: choices[0]!.value,
      }),
    );

    if (paperId === 0) return;

    showPaper(db, paperId, runId);
  }
}

async function selectRun(runs: SavedRun[], current: SavedRun | undefined) {
  if (!runs.length) {
    log.info("No runs yet.");
    return undefined;
  }

  const id = await answer(
    select({
      message: "Select a run to inspect",
      options: [
        { value: 0, label: "Back" },
        ...runs.map((run) => ({
          value: run.id,
          label: `#${run.id} · ${terminalText(run.title)}`,
          hint: `${kindLabel[run.kind]} · ${run.status} · ${terminalText(run.started)}`,
        })),
      ],
      initialValue: current?.id ?? 0,
    }),
  );
  const run = runs.find((item) => item.id === id);

  if (run) {
    note(
      lines([
        ["Type", kindLabel[run.kind]],
        ["Status", run.status],
        ["Started", run.started],
        ["Completed", run.completed],
        ["Limit", run.limit],
        [
          "Publication dates",
          `${publicationDateRange({ yearFrom: run.yearFrom, yearTo: run.yearTo }).from ?? "any"} – ${publicationDateRange({ yearFrom: run.yearFrom, yearTo: run.yearTo }).to ?? "any"}`,
        ],
        ["Language", run.language],
        ["PDF downloads", run.downloadPdf ? "yes" : "no"],
        ["Report", run.reportPath],
        ["Lens trace", run.traceId],
        ["Error", run.error],
      ]).join("\n"),
      `Run #${run.id} · ${terminalText(run.title)}`,
    );
  }

  return run;
}

function runOptions(run: SavedRun): ResearchOptions {
  const { title, limit, yearFrom, yearTo, language, downloadPdf } = run;
  return { title, limit, yearFrom, yearTo, language, downloadPdf: downloadPdf === 1 };
}

async function browseWorkspace(root: string, execute: Execute) {
  let connection: Database | undefined = openSavedWorkspace(root);
  let selectedRun: number | undefined;
  try {
    while (true) {
      const db: Database = connection ?? openSavedWorkspace(root);
      connection = db;
      const runs = listRuns(db);
      const current = runs.find((run) => run.id === selectedRun) ?? runs[0];
      const action = await answer(
        select({
          message: `${terminalText(root)}${current ? ` · run #${current.id} (${current.status})` : ""}`,
          options: [
            { value: "history", label: "Run history / select a run" },
            { value: "papers", label: "Browse all papers" },
            { value: "ranking", label: "Ranked papers for the selected run" },
            { value: "gaps", label: "Research gaps for the selected run" },
            { value: "tree", label: "Workspace file tree" },
            { value: "export", label: "Export the selected run" },
            { value: "repeat", label: "Repeat the selected run" },
            { value: "reanalyze", label: "Change title and reanalyze the collection" },
            { value: "gap_analysis", label: "Run gap analysis on the collection" },
            { value: "discovery", label: "Start a new discovery run" },
            { value: "reset", label: "Delete all research in this workspace" },
            { value: "back", label: "Choose another workspace" },
            { value: "exit", label: "Exit research" },
          ],
        }),
      );
      try {
        switch (action) {
          case "exit":
            return false;
          case "back":
            return true;
          case "history": {
            const run = await selectRun(runs, current);

            if (run) selectedRun = run.id;

            break;
          }
          case "papers":
            await browsePapers(db, current?.id ?? null, false);
            break;
          case "ranking":
            if (current) await browsePapers(db, current.id, true);
            else log.info("No runs yet.");

            break;
          case "gaps": {
            const gaps = current ? listResearchGaps(db, current.id) : [];

            if (!gaps.length) log.info("No research gaps recorded for the selected run.");

            for (const gap of gaps) {
              note(
                lines([
                  ["Aspect", gap.aspect],
                  ["Gap", gap.description],
                  ["Recommendation", gap.recommendation],
                ]).join("\n"),
                terminalText(gap.title),
              );
            }
            break;
          }
          case "tree":
            console.log(await workspaceTree(root));
            break;
          case "reset": {
            if (!(await confirmReset(root))) break;

            db.close();
            connection = undefined;
            const result = await resetWorkspace(root);
            selectedRun = undefined;
            log.success(
              `Deleted ${result.runs} runs, ${result.papers} papers and ${result.files} files.`,
            );
            break;
          }
          case "export": {
            if (!current) {
              log.info("No runs yet.");
              break;
            }

            const format = await answer(
              select<"csv" | "bib" | "back">({
                message: `Export ranked papers from run #${current.id}`,
                options: [
                  { value: "csv", label: "CSV" },
                  { value: "bib", label: "BibTeX" },
                  { value: "back", label: "Back" },
                ],
              }),
            );

            if (format === "back") break;

            const destination = await exportRun(db, root, current.id, format);
            log.success(`Exported: ${terminalText(destination)}`);
            break;
          }
          case "repeat":
          case "discovery":
          case "reanalyze":
          case "gap_analysis": {
            if (action === "repeat" && !current) {
              log.info("No runs yet.");
              break;
            }

            const kind = action === "repeat" ? current!.kind : action;

            if (kind !== "discovery" && !hasPapers(db)) {
              log.info("Discover papers before reanalyzing the collection.");
              break;
            }

            let options =
              current && action !== "discovery"
                ? runOptions(current)
                : (readResearchOptions(db) ?? defaults);

            if (action === "discovery") options = await askOptions(options);

            if (action === "reanalyze")
              options = { ...options, title: await askTitle(options.title) };

            if (await confirmRun(root, options, kind))
              selectedRun = await execute(root, options, kind);

            break;
          }
        }
      } catch (error) {
        if (error instanceof Cancelled) throw error;

        log.error(errorMessage(error));
      }
    }
  } finally {
    connection?.close();
  }
}

export async function runResearchSession(initialRoot: string | undefined, execute: Execute) {
  let root = initialRoot;
  try {
    while (true) {
      const selected = root ?? (await selectWorkspace());
      root = undefined;

      if (!selected) return;

      if (!workspaceDatabase(selected)) {
        const options = await askOptions(defaults);

        if (!(await confirmRun(selected, options, "discovery"))) {
          log.info("No changes made.");
          continue;
        }

        try {
          await execute(selected, options, "discovery");
        } catch (error) {
          log.error(errorMessage(error));

          if (!workspaceDatabase(selected)) continue;
        }
      }

      try {
        if (!(await browseWorkspace(selected, execute))) return;
      } catch (error) {
        if (error instanceof Cancelled) throw error;

        log.error(errorMessage(error));
      }
    }
  } catch (error) {
    if (!(error instanceof Cancelled)) throw error;

    cancel("Research session cancelled.");
  }
}
