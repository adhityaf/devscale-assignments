import { log } from "@clack/prompts";
import {
  buildCollectionInstructions,
  createCachedCollectionAgents,
  MIN_CACHEABLE_TOKENS,
  sharedPrefixPct,
} from "../../../agent/prompt-cache.ts";
import { lens } from "../../../observability/lens.ts";
import { COMPARISON_MODELS } from "../../../providers/models.ts";
import { logRun, SESSION_ID, traceContext, withAbort, writeLog } from "../context.ts";

const QUESTION = "Group the abstracts in the collection by topic and list their IDs.";
const OTHER_QUESTION = "Which abstracts are about reasoning in language models? List their IDs.";
const ATTEMPTS = [1, 2, 3] as const;

type Change = "none" | "question" | "middle";

const SCENARIOS: readonly { name: string; summary: string; change: Change }[] = [
  { name: "same-prompt", summary: "the same prompt on every attempt", change: "none" },
  {
    name: "question-changed",
    summary: "attempts 2-3 ask a different question at the end of the prompt",
    change: "question",
  },
  {
    name: "middle-changed",
    summary: "attempts 2-3 change the heading of the middle abstract in the instructions",
    change: "middle",
  },
];

type CacheRow = {
  model: string;
  scenario: string;
  attempt: number;
  changed: string;
  durationMs: number;
  inputTokens: number;
  cachedInputTokens: number;
  cacheHitPct: number;
  outputTokens: number;
  traceId: string;
};

export async function promptCache() {
  log.info(
    `Scenarios, ${ATTEMPTS.length} attempts each: ${SCENARIOS.map((s) => `${s.name} (${s.summary})`).join("; ")}.`,
  );
  log.info("Each scenario starts its instructions with a unique run tag, so attempt 1 is cold.");

  const rows: CacheRow[] = [];
  const runTags: Record<string, string> = {};
  for (const modelId of COMPARISON_MODELS) {
    for (const scenario of SCENARIOS) {
      const runTag = `${scenario.name}-${crypto.randomUUID().slice(0, 8)}`;
      runTags[`${modelId}/${scenario.name}`] = runTag;
      const agents = await createCachedCollectionAgents(modelId, runTag);
      for (const attempt of ATTEMPTS) {
        const changed = attempt > 1 ? scenario.change : "none";
        log.step(`${modelId} · ${scenario.name}: attempt ${attempt}/${ATTEMPTS.length}...`);
        const agent = changed === "middle" ? agents.editedMiddle : agents.original;
        const startedAt = performance.now();
        const outcome = await withAbort((abortSignal) =>
          agent.generate({
            prompt: changed === "question" ? OTHER_QUESTION : QUESTION,
            trace: traceContext("prompt-cache-compare", {
              model: modelId,
              scenario: scenario.name,
              attempt,
            }),
            abortSignal,
          }),
        );
        const durationMs = Math.round(performance.now() - startedAt);
        logRun("prompt cache run finished", outcome, {
          model: modelId,
          scenario: scenario.name,
          attempt,
          durationMs,
        });

        if (outcome.type !== "response")
          throw new Error(
            `${modelId} ${scenario.name} attempt ${attempt} ended with ${outcome.type}, not response.`,
          );

        const { inputTokens, cachedInputTokens, outputTokens } = outcome.usage;
        rows.push({
          model: modelId,
          scenario: scenario.name,
          attempt,
          changed,
          durationMs,
          inputTokens,
          cachedInputTokens,
          cacheHitPct: inputTokens > 0 ? Math.round((cachedInputTokens / inputTokens) * 100) : 0,
          outputTokens,
          traceId: outcome.trace?.traceId ?? "-",
        });
      }
    }
  }
  console.table(rows);

  const sample = { runTag: "sample", editedMiddle: false };
  const middleEditAtPct = sharedPrefixPct(
    buildCollectionInstructions(sample),
    buildCollectionInstructions({ ...sample, editedMiddle: true }),
  );
  const notes: string[] = [];
  for (const modelId of COMPARISON_MODELS) {
    for (const scenario of SCENARIOS) {
      const group = rows.filter((row) => row.model === modelId && row.scenario === scenario.name);
      log.success(
        `${modelId} · ${scenario.name}: hit ${group.map((row) => `${row.cacheHitPct}%`).join(" → ")}`,
      );

      if (group[0]!.cachedInputTokens > 0) {
        notes.push(
          `${modelId} · ${scenario.name}: attempt 1 was already a hit despite the unique run tag.`,
        );
      }

      if (group[0]!.inputTokens < MIN_CACHEABLE_TOKENS) {
        notes.push(
          `${modelId}: the prompt is only ${group[0]!.inputTokens} tokens, below the ${MIN_CACHEABLE_TOKENS}-token minimum. Extract more abstracts so the collection prefix grows.`,
        );
      }
    }
  }
  notes.push(
    `The middle-changed edit starts ${middleEditAtPct}% of the way into the instructions (by characters), so its attempt 2 can reuse about that share at most.`,
    "Caching is automatic at the provider (no promptCache flag); Anvia reports it as usage.cachedInputTokens. cacheHitPct = cachedInputTokens / inputTokens.",
  );
  for (const note of notes) log.warn(note);
  await lens.flush();
  const path = await writeLog("prompt-cache", {
    models: COMPARISON_MODELS,
    sessionId: SESSION_ID,
    questions: { original: QUESTION, changed: OTHER_QUESTION },
    scenarios: SCENARIOS,
    runTags,
    middleEditAtPct,
    minCacheableTokens: MIN_CACHEABLE_TOKENS,
    rows,
    notes,
  });
  log.info(`Log saved: ${path}`);
}
