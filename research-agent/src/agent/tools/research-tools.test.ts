import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ToolSpan } from "./research-tools.ts";

const dir = mkdtempSync(join(tmpdir(), "research-tools-"));
Bun.env.DB_PATH = join(dir, "test.sqlite");
Bun.env.AUDIT_LOG_PATH = join(dir, "audit.ndjson");
Bun.env.AUDIT_ACTOR = "tester";

const db = await import("../../db/sqlite.ts");
const results = await import("./tool-results.ts");
const { createResearchTools, summarizeSpans } = await import("./research-tools.ts");

type Row = Parameters<typeof db.saveAbstraction>[0];
const row = (text: string, keywords: string): Row => ({
  original_text: text,
  background: null,
  objective: `Objective: ${text}`,
  methodology: null,
  results: null,
  conclusion: null,
  keywords,
});

let grpcId = 0;
let zmqId = 0;

beforeAll(() => {
  db.initializeDatabase();
  grpcId = Number(
    db.saveAbstraction(row("A gRPC latency study on a local network.", "gRPC, latency")),
  );
  zmqId = Number(
    db.saveAbstraction(row("A ZeroMQ throughput study on a cluster.", "ZeroMQ, throughput")),
  );
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

const auditLines = () =>
  readFileSync(Bun.env.AUDIT_LOG_PATH!, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));

describe("tool results", () => {
  test("search returns flat rows with a total and a hint", () => {
    const result = results.searchAbstractsResult("grpc");
    expect(result).toMatchObject({ ok: true, total: 1, shown: 1 });
    expect(result.results[0]).toMatchObject({ id: grpcId });
  });

  test("empty search teaches the next step", () => {
    const result = results.searchAbstractsResult("quantum");
    expect(result).toMatchObject({ ok: true, total: 0 });
    expect(result.hint).toContain("shorter keyword");
  });

  test("unknown ID is NOT_FOUND, not retryable, and says not to guess", () => {
    const result = results.getAbstractResult(999);
    expect(result).toMatchObject({ ok: false, code: "NOT_FOUND", retryable: false });

    if (!result.ok) expect(result.hint).toContain("Do not guess another ID");
  });

  test("found abstract is flat and omits the source text", () => {
    const result = results.getAbstractResult(grpcId);
    expect(result).toMatchObject({ ok: true, id: grpcId, keywords: "gRPC, latency" });
    expect(result).not.toHaveProperty("original_text");
  });

  test("busy database is the only retryable failure", () => {
    expect(
      results.toToolFailure(Object.assign(new Error("locked"), { code: "SQLITE_BUSY" })),
    ).toMatchObject({ code: "DB_BUSY", retryable: true });
    expect(results.toToolFailure(new Error("boom"))).toMatchObject({
      code: "INTERNAL",
      retryable: false,
    });
  });
});

describe("delete_abstract", () => {
  test("soft delete hides the row, records who, and is idempotent", async () => {
    const spans: ToolSpan[] = [];
    const [, , deleteTool] = createResearchTools({
      lookupLatencyMs: 0,
      spans,
      audit: { actor: "tester", sessionId: "test-session" },
    });

    expect(await deleteTool.call({ id: zmqId })).toMatchObject({
      ok: true,
      deletedId: zmqId,
      deletedBy: "tester",
    });
    expect(results.getAbstractResult(zmqId)).toMatchObject({ ok: false, code: "DELETED" });
    expect(results.searchAbstractsResult("zeromq")).toMatchObject({ total: 0 });
    expect(db.listAbstractions().map((entry) => entry.id)).not.toContain(zmqId);

    expect(await deleteTool.call({ id: zmqId })).toMatchObject({ ok: false, code: "DELETED" });

    const deletes = auditLines().filter((line) => line.tool === "delete_abstract");
    expect(deletes.map((line) => `${line.phase}:${line.outcome ?? "-"}`)).toEqual([
      "attempt:-",
      "result:ok",
      "attempt:-",
      "result:error",
    ]);
    expect(deletes[0]).toMatchObject({
      actor: "tester",
      sessionId: "test-session",
      args: { id: zmqId },
    });
  });

  test("approval is skipped for IDs that cannot be deleted", () => {
    expect(results.describeDeleteApproval(999)).toBeUndefined();
    expect(results.describeDeleteApproval(grpcId)).toContain(`ID ${grpcId}`);
  });
});

describe("summarizeSpans", () => {
  test("wall time merges overlap and reports peak parallelism", () => {
    const span = (startedAt: number, endedAt: number) => ({
      tool: "t",
      input: {},
      startedAt,
      endedAt,
    });
    expect(summarizeSpans([span(0, 500), span(0, 500), span(0, 500)])).toEqual({
      calls: 3,
      sumMs: 1500,
      wallMs: 500,
      peakParallel: 3,
    });
    expect(summarizeSpans([span(0, 500), span(500, 1000)])).toEqual({
      calls: 2,
      sumMs: 1000,
      wallMs: 1000,
      peakParallel: 1,
    });
  });
});
