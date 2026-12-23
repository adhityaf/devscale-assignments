import { createTool } from "@anvia/core";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { findAbstraction } from "../../db/sqlite.ts";
import { writeAudit, type AuditContext } from "../../loggers/audit-logger.ts";
import {
  deleteAbstractResult,
  describeDeleteApproval,
  fail,
  getAbstractResult,
  searchAbstractsResult,
  toToolFailure,
  type ToolFailure,
} from "./tool-results.ts";

export type ToolSpan = { tool: string; input: unknown; startedAt: number; endedAt: number };

type ResearchToolOptions = {
  lookupLatencyMs: number;
  spans: ToolSpan[];
  audit: AuditContext;
};

type ToolResult = { ok: true } | ToolFailure;

type RunToolOptions = {
  spans: ToolSpan[];
  audit: AuditContext;
  tool: string;
  args: Record<string, unknown>;
  abortSignal?: AbortSignal | undefined;
  mutates?: boolean;
};

function isAbort(error: unknown, signal: AbortSignal | undefined) {
  return signal?.aborted === true || (error instanceof Error && error.name === "AbortError");
}

const auditUnavailable = () =>
  fail(
    "AUDIT_UNAVAILABLE",
    "The audit log could not be written, so the tool did not run.",
    "Do not retry. Tell the user that the audit log (logs/audit.ndjson) could not be written and the action was cancelled.",
  );

export async function runTool<T extends ToolResult>(
  options: RunToolOptions,
  run: () => T | Promise<T>,
): Promise<T | ToolFailure> {
  const { spans, audit, tool, args, abortSignal, mutates = false } = options;

  if (mutates) {
    try {
      writeAudit({ ...audit, event: "tool_call", phase: "attempt", tool, args });
    } catch {
      return auditUnavailable();
    }
  }

  const startedAt = performance.now();
  let result: T | ToolFailure;
  let abortError: unknown;
  try {
    result = await run();
  } catch (error) {
    if (!isAbort(error, abortSignal)) {
      result = toToolFailure(error);
    } else {
      abortError = error;
      result = fail(
        "INTERNAL",
        "Cancelled by the user.",
        "Do not continue with the remaining steps.",
      );
    }
  }
  const endedAt = performance.now();
  spans.push({ tool, input: args, startedAt, endedAt });

  let audited = true;
  let outcome: "ok" | "error" | "cancelled" = result.ok ? "ok" : "error";

  if (abortError !== undefined) outcome = "cancelled";

  try {
    writeAudit({
      ...audit,
      event: "tool_call",
      phase: "result",
      tool,
      args,
      outcome,
      code: result.ok ? undefined : result.code,
      durationMs: Math.round(endedAt - startedAt),
    });
  } catch {
    audited = false;
  }

  if (abortError !== undefined) throw abortError;

  return audited ? result : auditUnavailable();
}

export function createResearchTools({ lookupLatencyMs, spans, audit }: ResearchToolOptions) {
  const searchAbstracts = createTool({
    name: "search_abstracts",
    description:
      "Search stored abstracts by keyword in the source text, objective, or keywords. Returns ok, total, shown, hint, and results with id, preview, keywords (at most 10, highest ID first).",
    inputSchema: z.object({
      query: z
        .string()
        .trim()
        .min(1)
        .max(200)
        .describe('One keyword or short phrase, for example "gRPC" or "microservice"'),
    }),
    handler: async ({ query }, context) => {
      const abortSignal = context.abortSignal;
      return runTool(
        { spans, audit, tool: "search_abstracts", args: { query }, abortSignal },
        async () => {
          await sleep(lookupLatencyMs, undefined, { signal: abortSignal });
          return searchAbstractsResult(query);
        },
      );
    },
  });

  const getAbstract = createTool({
    name: "get_abstract",
    description:
      "Get the details of one abstract by ID: background, objective, methodology, results, conclusion, keywords. If ok=false, follow the hint. For several IDs, call this tool once per ID in the same turn.",
    inputSchema: z.object({
      id: z
        .number()
        .int()
        .positive()
        .describe("Abstract ID from search_abstracts results or from the user"),
    }),
    handler: async ({ id }, context) => {
      const abortSignal = context.abortSignal;
      return runTool(
        { spans, audit, tool: "get_abstract", args: { id }, abortSignal },
        async () => {
          await sleep(lookupLatencyMs, undefined, { signal: abortSignal });
          return getAbstractResult(id);
        },
      );
    },
  });

  const deleteAbstract = createTool({
    name: "delete_abstract",
    description:
      "Delete one abstract (soft delete: hidden from every list and tool, but kept on record). Requires user approval. Use only when the user explicitly asks to delete a specific ID.",
    inputSchema: z.object({
      id: z.number().int().positive().describe("ID of the abstract to delete"),
    }),
    requiresApproval: ({ id }) => {
      if (findAbstraction(id).status !== "found") return false;

      return { reason: describeDeleteApproval(id) };
    },
    handler: ({ id }, context) =>
      runTool(
        {
          spans,
          audit,
          tool: "delete_abstract",
          args: { id },
          abortSignal: context.abortSignal,
          mutates: true,
        },
        () => deleteAbstractResult(id, audit.actor, new Date().toISOString()),
      ),
  });

  return [searchAbstracts, getAbstract, deleteAbstract] as const;
}

export function summarizeSpans(spans: readonly ToolSpan[]) {
  const sorted = [...spans].sort((a, b) => a.startedAt - b.startedAt);
  let wallMs = 0;
  let coverEnd = Number.NEGATIVE_INFINITY;
  for (const span of sorted) {
    const start = Math.max(span.startedAt, coverEnd);

    if (span.endedAt > start) wallMs += span.endedAt - start;

    coverEnd = Math.max(coverEnd, span.endedAt);
  }

  const edges = spans
    .flatMap((span) => [
      { at: span.startedAt, delta: 1 },
      { at: span.endedAt, delta: -1 },
    ])
    .sort((a, b) => a.at - b.at || a.delta - b.delta);
  let running = 0;
  let peak = 0;
  for (const edge of edges) {
    running += edge.delta;
    peak = Math.max(peak, running);
  }

  return {
    calls: spans.length,
    sumMs: spans.reduce((total, span) => total + (span.endedAt - span.startedAt), 0),
    wallMs,
    peakParallel: peak,
  };
}
