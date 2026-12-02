import { log } from "@clack/prompts";
import { createResearchAgent } from "../../../agent/research-agent.ts";
import {
  createResearchTools,
  summarizeSpans,
  type ToolSpan,
} from "../../../agent/tools/research-tools.ts";
import { listAbstractions } from "../../../db/sqlite.ts";
import { lens } from "../../../observability/lens.ts";
import { COMPARISON_MODELS, resolveModel } from "../../../providers/models.ts";
import {
  AUDIT,
  BENCH_RUNS,
  LOOKUP_LATENCY_MS,
  logRun,
  median,
  SESSION_ID,
  traceContext,
  withAbort,
  writeLog,
} from "../context.ts";

const CONCURRENCY_LEVELS = [1, 3] as const;

type BenchRow = {
  model: string;
  run: number;
  toolConcurrency: number;
  totalMs: number;
  toolCalls: number;
  toolSumMs: number;
  toolWallMs: number;
  peakParallel: number;
  totalTokens: number;
  traceId: string;
};

export async function benchmarkConcurrency() {
  const ids = listAbstractions()
    .map((abstraction) => abstraction.id)
    .sort((a, b) => a - b)
    .slice(0, 3);

  if (ids.length < 3)
    throw new Error(
      "The benchmark needs at least 3 stored abstracts. Extract some first with bun run start.",
    );

  const prompt = `Fetch the details of abstracts with IDs ${ids.join(", ")}, then compare their research objectives in three short bullet points.`;
  log.info(
    `Lookup tools use a simulated latency of ${LOOKUP_LATENCY_MS} ms per call (LOOKUP_LATENCY_MS) to mimic remote I/O.`,
  );
  log.info(
    `Models: ${COMPARISON_MODELS.join(", ")}. Each configuration runs ${BENCH_RUNS}× (BENCH_RUNS); the summary uses the median.`,
  );

  const rows: BenchRow[] = [];
  const timelines = [];
  for (const modelId of COMPARISON_MODELS) {
    const { model, effort } = await resolveModel(modelId, "low");
    for (let run = 1; run <= BENCH_RUNS; run += 1)
      for (const toolConcurrency of CONCURRENCY_LEVELS) {
        const spans: ToolSpan[] = [];
        const agent = createResearchAgent({
          id: `bench-concurrency-${toolConcurrency}`,
          model,
          effort,
          tools: createResearchTools({ lookupLatencyMs: LOOKUP_LATENCY_MS, spans, audit: AUDIT }),
        });
        log.step(`${modelId} run ${run}/${BENCH_RUNS}: toolConcurrency=${toolConcurrency}...`);
        const startedAt = performance.now();
        const outcome = await withAbort((abortSignal) =>
          agent.generate({
            prompt,
            toolConcurrency,
            trace: traceContext("tool-concurrency-bench", {
              model: modelId,
              toolConcurrency,
              lookupLatencyMs: LOOKUP_LATENCY_MS,
            }),
            abortSignal,
          }),
        );
        const totalMs = Math.round(performance.now() - startedAt);
        const summary = summarizeSpans(spans);
        logRun("bench run finished", outcome, {
          model: modelId,
          run,
          toolConcurrency,
          totalMs,
          toolWallMs: Math.round(summary.wallMs),
          peakParallel: summary.peakParallel,
        });

        if (outcome.type !== "response")
          throw new Error(
            `${modelId} run toolConcurrency=${toolConcurrency} ended with ${outcome.type}, not response.`,
          );

        const traceId = outcome.trace?.traceId;

        if (traceId) {
          await lens.score({
            traceId,
            name: "tool-wall-ms",
            value: Math.round(summary.wallMs),
            dataType: "NUMERIC",
            source: "telemetry",
            metadata: { model: modelId, toolConcurrency, lookupLatencyMs: LOOKUP_LATENCY_MS },
          });
        }

        const timeline = spans.map((span) => ({
          tool: span.tool,
          input: span.input,
          startMs: Math.round(span.startedAt - startedAt),
          endMs: Math.round(span.endedAt - startedAt),
        }));
        for (const entry of timeline) {
          log.message(
            `${entry.tool} ${JSON.stringify(entry.input)}  +${entry.startMs}ms → +${entry.endMs}ms`,
          );
        }
        timelines.push({ model: modelId, run, toolConcurrency, timeline });
        rows.push({
          model: modelId,
          run,
          toolConcurrency,
          totalMs,
          toolCalls: summary.calls,
          toolSumMs: Math.round(summary.sumMs),
          toolWallMs: Math.round(summary.wallMs),
          peakParallel: summary.peakParallel,
          totalTokens: outcome.usage.totalTokens,
          traceId: traceId ?? "-",
        });
      }
  }

  console.table(rows);
  const summary = COMPARISON_MODELS.flatMap((modelId) =>
    CONCURRENCY_LEVELS.map((toolConcurrency) => {
      const group = rows.filter(
        (row) => row.model === modelId && row.toolConcurrency === toolConcurrency,
      );
      return {
        model: modelId,
        toolConcurrency,
        runs: group.length,
        medianToolWallMs: median(group.map((row) => row.toolWallMs)),
        medianTotalMs: median(group.map((row) => row.totalMs)),
        minPeakParallel: Math.min(...group.map((row) => row.peakParallel)),
      };
    }),
  );
  console.table(summary);

  for (const modelId of COMPARISON_MODELS) {
    const [sequential, parallel] = summary.filter((entry) => entry.model === modelId) as [
      (typeof summary)[number],
      (typeof summary)[number],
    ];

    if (parallel.minPeakParallel < 2) {
      log.warn(
        `${modelId}: in at least one run the model did not call several tools in one turn, so nothing could run in parallel.`,
      );
    }

    if (parallel.medianToolWallMs > 0) {
      log.success(
        `${modelId}: median tool time ${sequential.medianToolWallMs} ms → ${parallel.medianToolWallMs} ms (${(sequential.medianToolWallMs / parallel.medianToolWallMs).toFixed(2)}× faster).`,
      );
    }
  }

  const note =
    "toolWallMs measures the effect of toolConcurrency. totalMs is dominated by model latency (several LLM turns), which varies between runs, so it is not used to judge concurrency.";
  log.info(note);

  await lens.flush();
  const path = await writeLog("concurrency", {
    models: COMPARISON_MODELS,
    sessionId: SESSION_ID,
    lookupLatencyMs: LOOKUP_LATENCY_MS,
    benchRuns: BENCH_RUNS,
    prompt,
    note,
    rows,
    summary,
    timelines,
  });
  log.info(`Log saved: ${path}`);
}
