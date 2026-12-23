import { assertEvalPassed, printEvalResult } from "@anvia/core/evals";
import type { ResearchOptions } from "../db/academic.ts";
import { evaluateWebResearch } from "../agent/web-research-eval.ts";
import { parseResearchTopic, runWebResearch } from "../agent/web-research.ts";
import { lens } from "../observability/lens.ts";
import { createWebResearchModel } from "../providers/gateway-connection.ts";
import { Cancelled, errorMessage, requireTty } from "./agent/context.ts";
import { parseResearchArgs, usage } from "./research-options.ts";
import {
  confirmReset,
  confirmRun,
  promptWorkspacePath,
  runResearchSession,
} from "./research-session.ts";
import {
  resetWorkspace,
  terminalText,
  workspaceDatabase,
  type RunKind,
} from "./research-workspace.ts";

type WithSignal = <T>(operation: (signal: AbortSignal) => Promise<T>) => Promise<T>;

export async function runResearchCli(args: string[], withSignal: WithSignal) {
  const positional = args.indexOf("--");
  const flags = positional === -1 ? args : args.slice(0, positional);

  if (flags.includes("--help") || flags.includes("-h")) {
    console.log(usage);
    return;
  }

  const input = parseResearchArgs(args);
  const execute = (root: string, options: ResearchOptions, kind: RunKind) =>
    withSignal(async (signal) => {
      const model = createWebResearchModel();
      const result = await runWebResearch(root, options, model, signal, kind);
      console.log(`Saved: ${terminalText(result.reportPath)}`);

      if (result.trace?.traceId) console.log(`Lens trace: ${terminalText(result.trace.traceId)}`);

      return result.runId;
    });

  if (input.reset) {
    const interactive = process.stdin.isTTY && process.stdout.isTTY;

    if (!input.root && (input.yes || !interactive)) {
      throw new Error(`--workspace is required when running without prompts.\n${usage}`);
    }

    if (!input.yes && !interactive) {
      throw new Error(`Use --yes to confirm a noninteractive run.\n${usage}`);
    }

    const root = input.root ?? (await promptWorkspacePath("open"));

    if (!workspaceDatabase(root)) throw new Error("No research workspace found there.");

    if (!input.yes && !(await confirmReset(root))) {
      console.log("No changes made.");
      return;
    }

    const result = await resetWorkspace(root);
    console.log(`Deleted ${result.runs} runs, ${result.papers} papers and ${result.files} files.`);
    return;
  }

  if (input.title === undefined) {
    requireTty();
    await runResearchSession(input.root, execute);
    return;
  }

  input.options.title = parseResearchTopic(input.title, usage);
  const interactive = process.stdin.isTTY && process.stdout.isTTY;

  if (!input.root && (input.yes || !interactive)) {
    throw new Error(`--workspace is required when running without prompts.\n${usage}`);
  }

  if (!input.yes && !interactive) {
    throw new Error(`Use --yes to confirm a noninteractive run.\n${usage}`);
  }

  const root = input.root ?? (await promptWorkspacePath());
  workspaceDatabase(root);

  if (!input.yes && !(await confirmRun(root, input.options, "discovery"))) {
    console.log("No changes made.");
    return;
  }

  await execute(root, input.options, "discovery");
}

const withStandaloneSignal: WithSignal = async (operation) => {
  const controller = new AbortController();
  const interrupt = () => controller.abort(new Error("Research cancelled."));
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);

  try {
    return await operation(controller.signal);
  } finally {
    process.off("SIGINT", interrupt);
    process.off("SIGTERM", interrupt);
  }
};

async function main(args: string[]) {
  const [command, ...words] = args;
  try {
    if (command === "run") {
      await runResearchCli(words, withStandaloneSignal);
      return;
    }

    if (
      command === "--help" ||
      command === "-h" ||
      (command === "eval" && words.length === 1 && (words[0] === "--help" || words[0] === "-h"))
    ) {
      console.log(usage);
      return;
    }

    if (command !== "eval" || words.length) throw new Error(usage);

    await withStandaloneSignal(async (signal) => {
      const result = await evaluateWebResearch(createWebResearchModel(), signal);
      printEvalResult(result, {
        redact: (value, { kind }) => (kind === "output" ? "See saved Markdown report" : value),
      });

      if (result.reporterErrors.length) {
        throw new AggregateError(result.reporterErrors, "Lens eval reporting failed.");
      }

      assertEvalPassed(result);
    });
  } finally {
    await lens.close();
  }
}

if (import.meta.main) {
  try {
    await main(Bun.argv.slice(2));
  } catch (error) {
    if (error instanceof Cancelled) console.log("Research cancelled.");
    else {
      console.error(error instanceof Error ? errorMessage(error) : "Research failed.");
      process.exitCode = 1;
    }
  }
}
