import type { Usage } from "@anvia/core/completion";
import { isCancel } from "@clack/prompts";
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { LOG_DIR } from "../../config/paths.ts";
import { logger } from "../../loggers/app-logger.ts";
import { resolveActor } from "../../loggers/audit-logger.ts";

export const AGENT_MODEL = Bun.env.AGENT_MODEL ?? "gpt-6-luna";
export const LOOKUP_LATENCY_MS = parseLatency(Bun.env.LOOKUP_LATENCY_MS);
export const SESSION_ID = `cli-${crypto.randomUUID()}`;
export const ACTOR = resolveActor();
export const AUDIT = { actor: ACTOR, sessionId: SESSION_ID };
const USER_ID = `user-${createHash("sha256").update(ACTOR).digest("hex").slice(0, 16)}`;
export const appLog = logger.child({ sessionId: SESSION_ID, userId: USER_ID });
export const BENCH_RUNS = parsePositiveInt("BENCH_RUNS", Bun.env.BENCH_RUNS, 1);

export class Cancelled extends Error {}

function parseLatency(raw: string | undefined) {
  if (raw === undefined || raw.trim() === "") return 500;

  const value = Number(raw);

  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`LOOKUP_LATENCY_MS must be an integer >= 0, not "${raw}".`);
  }

  return value;
}

function parsePositiveInt(name: string, raw: string | undefined, fallback: number) {
  if (raw === undefined || raw.trim() === "") return fallback;

  const value = Number(raw);

  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`${name} must be an integer >= 1, not "${raw}".`);
  }

  return value;
}

export function median(values: readonly number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

export async function answer<T>(prompt: Promise<T>): Promise<Exclude<T, symbol>> {
  const value = await prompt;

  if (isCancel(value)) throw new Cancelled();

  return value as Exclude<T, symbol>;
}

export function requireTty() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("This mode needs an interactive terminal.");
  }
}

export function traceContext(name: string, metadata: Record<string, string | number>) {
  return {
    name,
    userId: USER_ID,
    sessionId: SESSION_ID,
    tags: ["day6", "observed-cli-agent"],
    version: "day6-v1",
    metadata,
  };
}

let activeRun: AbortController | undefined;

export async function withAbort<T>(run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  activeRun = controller;
  try {
    return await run(controller.signal);
  } finally {
    activeRun = undefined;
  }
}

export function abortActiveRun() {
  if (!activeRun) return false;

  activeRun.abort();
  return true;
}

export function errorMessage(error: unknown) {
  return stripVTControlCharacters(error instanceof Error ? error.message : String(error));
}

export function usageRow(usage: Usage) {
  return {
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    reasoningTokens: usage.details?.output_reasoning_tokens ?? 0,
    cachedInputTokens: usage.cachedInputTokens,
    totalTokens: usage.totalTokens,
  };
}

export function logRun(
  event: string,
  outcome: { type: string; usage: Usage; trace?: { traceId?: string | undefined } | undefined },
  extra: Record<string, unknown> = {},
) {
  appLog.info(event, {
    outcomeType: outcome.type,
    traceId: outcome.trace?.traceId,
    ...usageRow(outcome.usage),
    ...extra,
  });
}

export async function writeLog(kind: string, data: unknown) {
  await mkdir(LOG_DIR, { recursive: true });
  const path = join(LOG_DIR, `${kind}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  await Bun.write(path, `${JSON.stringify(data, null, 2)}\n`);
  appLog.info("result log written", { kind, path });
  return path;
}
