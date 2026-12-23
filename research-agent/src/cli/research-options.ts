import { resolve } from "node:path";
import type { ResearchOptions } from "../db/academic.ts";

export const usage = `Usage:
  bun run research
  bun run research --workspace <directory>
  bun run research "<title>" --workspace <directory> [--limit 1..20] [--language en|id]
                   [--year-from YYYY] [--year-to YYYY] [--pdf] [--yes]
  bun run research --reset --workspace <directory> [--yes]
  bun run agent research [same options]
  bun run eval

Without a title, open the interactive research menu. Use --yes to approve a direct
run without an interactive prompt. Use --pdf to opt in to open-access PDF downloads.
Use --reset to delete all runs, papers, reports, PDFs and exports in a workspace.`;

export const defaults: ResearchOptions = {
  title: "",
  limit: 5,
  yearFrom: null,
  yearTo: null,
  language: "en",
  downloadPdf: false,
};

export function validateWorkspace(raw: string) {
  if (!raw.trim() || raw.includes("\0"))
    throw new Error("Workspace path must be a directory path.");

  return resolve(raw);
}

export function parseLimit(raw: string) {
  if (!/^(?:[1-9]|1\d|20)$/.test(raw))
    throw new Error("Paper limit must be an integer from 1 to 20.");

  return Number(raw);
}

export function parseYear(raw: string, label: "Start year" | "End year") {
  if (!/^\d{4}$/.test(raw) || raw === "0000")
    throw new Error(`${label} must be a four-digit year.`);

  return Number(raw);
}

export function checkYearRange(yearFrom: number | null, yearTo: number | null) {
  if (yearFrom !== null && yearTo !== null && yearFrom > yearTo) {
    throw new Error("Start year must not exceed end year.");
  }
}

export function parseResearchArgs(args: string[]) {
  const options = { ...defaults };
  const title: string[] = [];
  const flags = new Set<string>();
  let root: string | undefined;
  let yes = false;
  let reset = false;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;

    if (arg === "--") {
      title.push(...args.slice(index + 1));
      break;
    }

    if (!arg.startsWith("-")) {
      title.push(arg);
      continue;
    }

    if (flags.has(arg)) throw new Error(`Repeated option: ${arg}`);

    flags.add(arg);

    if (arg === "--yes") {
      yes = true;
      continue;
    }

    if (arg === "--pdf") {
      options.downloadPdf = true;
      continue;
    }

    if (arg === "--reset") {
      reset = true;
      continue;
    }

    if (!["--workspace", "--limit", "--year-from", "--year-to", "--language"].includes(arg)) {
      throw new Error(`Unknown option: ${arg}`);
    }

    const value = args[++index];

    if (!value || value.startsWith("-")) throw new Error(`${arg} needs a value.`);

    switch (arg) {
      case "--workspace":
        root = validateWorkspace(value);
        break;
      case "--limit":
        options.limit = parseLimit(value);
        break;
      case "--year-from":
        options.yearFrom = parseYear(value, "Start year");
        break;
      case "--year-to":
        options.yearTo = parseYear(value, "End year");
        break;
      case "--language":
        if (value !== "en" && value !== "id") throw new Error("Language must be id or en.");

        options.language = value;
    }
  }

  checkYearRange(options.yearFrom, options.yearTo);

  if (reset && title.length) {
    throw new Error(`Do not supply a research title with --reset.\n${usage}`);
  }

  if (!reset && !title.length && [...flags].some((arg) => arg !== "--workspace")) {
    throw new Error(`Supply a research title with these options.\n${usage}`);
  }

  return { title: title.length ? title.join(" ") : undefined, root, options, yes, reset };
}
