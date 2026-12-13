import { assertEvalPassed, printEvalResult } from "@anvia/core/evals";
import { evaluateWebResearch } from "../agent/web-research-eval.ts";
import { runWebResearch } from "../agent/web-research.ts";
import { lens } from "../observability/lens.ts";
import { createWebResearchModel } from "../providers/gateway-connection.ts";

const usage = `Usage:
  bun run research "<topic with a quantitative question>"
  bun run eval`;

async function main(args: string[]) {
  const [command, ...words] = args;

  if (command === "--help" || words.includes("--help")) {
    console.log(usage);
    return;
  }

  const topic = words.join(" ").trim();

  if ((command !== "run" && command !== "eval") || (command === "eval" && words.length)) {
    throw new Error(usage);
  }

  if (command === "run" && (!topic || topic.length > 1_000)) {
    throw new Error(`Research topic must contain 1 to 1,000 characters.\n${usage}`);
  }

  const controller = new AbortController();
  const interrupt = () => controller.abort(new Error("Research cancelled."));
  process.once("SIGINT", interrupt);
  process.once("SIGTERM", interrupt);

  try {
    const model = createWebResearchModel();

    if (command === "eval") {
      const result = await evaluateWebResearch(model, controller.signal);
      printEvalResult(result);

      if (result.reporterErrors.length) {
        throw new AggregateError(result.reporterErrors, "Lens eval reporting failed.");
      }

      assertEvalPassed(result);
      return;
    }

    const result = await runWebResearch(topic, model, controller.signal);
    console.log(`Saved: ${result.reportPath}`);

    if (result.trace?.traceId) console.log(`Lens trace: ${result.trace.traceId}`);
  } finally {
    try {
      await lens.close();
    } finally {
      process.off("SIGINT", interrupt);
      process.off("SIGTERM", interrupt);
    }
  }
}

try {
  await main(Bun.argv.slice(2));
} catch (error) {
  console.error(error instanceof Error ? error.message : "Research failed.");
  process.exitCode = 1;
}
