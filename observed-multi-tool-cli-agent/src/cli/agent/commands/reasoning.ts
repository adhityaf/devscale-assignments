import { log } from "@clack/prompts";
import { createResearchAgent } from "../../../agent/research-agent.ts";
import { lens } from "../../../observability/lens.ts";
import { COMPARISON_MODELS, resolveModel } from "../../../providers/models.ts";
import { logRun, SESSION_ID, traceContext, usageRow, withAbort, writeLog } from "../context.ts";

const REASONING_INSTRUCTIONS =
  "You are a research methodologist. Answer in English, concisely and in a structured way.";
const REASONING_PROMPT = `A study compared gRPC and ZeroMQ latency on a local network using the same message size.
Design a fair follow-up experiment: variables, metrics, number of repetitions, and three threats to validity with their mitigations.`;
const EFFORTS = ["low", "high"] as const;

type ReasoningRow = {
  model: string;
  effort: string;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  cachedInputTokens: number;
  totalTokens: number;
  answerChars: number;
  traceId: string;
};

export async function compareReasoning() {
  const rows: ReasoningRow[] = [];
  for (const modelId of COMPARISON_MODELS) {
    for (const effort of EFFORTS) await resolveModel(modelId, effort);

    const { model } = await resolveModel(modelId, "low");
    const agent = createResearchAgent({
      id: `reasoning-compare-${modelId}`,
      model,
      effort: "low",
      instructions: REASONING_INSTRUCTIONS,
    });
    for (const effort of EFFORTS) {
      log.step(`Running ${modelId} with reasoningEffort=${effort}...`);
      const startedAt = performance.now();
      const outcome = await withAbort((abortSignal) =>
        agent.generate({
          prompt: REASONING_PROMPT,
          controls: { reasoningEffort: effort },
          trace: traceContext("reasoning-compare", { model: modelId, effort }),
          abortSignal,
        }),
      );
      const durationMs = Math.round(performance.now() - startedAt);
      logRun("reasoning run finished", outcome, { model: modelId, effort, durationMs });

      if (outcome.type !== "response")
        throw new Error(`${modelId} run ${effort} ended with ${outcome.type}, not response.`);

      rows.push({
        model: modelId,
        effort,
        durationMs,
        ...usageRow(outcome.usage),
        answerChars: outcome.output.length,
        traceId: outcome.trace?.traceId ?? "-",
      });
    }
  }

  const diffs = COMPARISON_MODELS.map((modelId) => {
    const [low, high] = rows.filter((row) => row.model === modelId) as [ReasoningRow, ReasoningRow];
    return {
      model: modelId,
      effort: "high - low",
      durationMs: high.durationMs - low.durationMs,
      inputTokens: high.inputTokens - low.inputTokens,
      outputTokens: high.outputTokens - low.outputTokens,
      reasoningTokens: high.reasoningTokens - low.reasoningTokens,
      cachedInputTokens: high.cachedInputTokens - low.cachedInputTokens,
      totalTokens: high.totalTokens - low.totalTokens,
      answerChars: high.answerChars - low.answerChars,
      traceId: "-",
    };
  });
  console.table([...rows, ...diffs]);

  const notes: string[] = [];
  for (const modelId of COMPARISON_MODELS) {
    const reported = rows.some((row) => row.model === modelId && row.reasoningTokens > 0);

    if (!reported) {
      notes.push(
        `${modelId}: the provider reported no reasoning tokens (completion_tokens_details.reasoning_tokens = 0); any reasoning is counted inside outputTokens.`,
      );
    }
  }
  notes.push(
    "One run per model and effort (n=1), and low always runs first; rerun to see the variance.",
  );
  for (const note of notes) log.warn(note);

  await lens.flush();
  const path = await writeLog("reasoning", {
    models: COMPARISON_MODELS,
    sessionId: SESSION_ID,
    prompt: REASONING_PROMPT,
    rows,
    diffs,
    notes,
  });
  log.info(`Log saved: ${path}`);
}
