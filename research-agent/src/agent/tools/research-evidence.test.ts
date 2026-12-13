import type { Message } from "@anvia/core/completion";
import { expect, test } from "bun:test";
import { assertResearchEvidence } from "./research-evidence.ts";

const retrieved: Message = {
  role: "tool",
  content: [
    {
      type: "tool-result",
      toolCallId: "search",
      toolName: "web_search",
      output: { type: "json", value: { results: [{ url: "https://example.org/facts" }] } },
    },
    {
      type: "tool-result",
      toolCallId: "fetch",
      toolName: "web_fetch",
      output: {
        type: "json",
        value: { status: 200, url: "https://example.org/facts", content: "Values: 6 and 2." },
      },
    },
  ],
};

const report =
  "# Values\n\n## Calculation\n\n```text\n6 - 2 = 4\n```\n\n## Sources\n\n- <https://example.org/facts>";

test("failed sandbox executions cannot count as research evidence", () => {
  const failed: Message = {
    role: "tool",
    content: [
      {
        type: "tool-result",
        toolCallId: "code",
        toolName: "run_code",
        output: { type: "json", value: { exitCode: 1, timedOut: false, stdout: "partial output" } },
      },
    ],
  };
  expect(() => assertResearchEvidence(report, [retrieved, failed])).toThrow(
    "does not match successful sandbox output",
  );
});

const retried: Message = {
  role: "tool",
  content: [
    {
      type: "tool-result",
      toolCallId: "code-1",
      toolName: "run_code",
      output: { type: "error-text", value: "Execution failed" },
    },
    {
      type: "tool-result",
      toolCallId: "code-2",
      toolName: "run_code",
      output: { type: "json", value: { exitCode: 0, timedOut: false, stdout: "6 - 2 = 4\n" } },
    },
  ],
};

test("rejects a calculation altered after successful sandbox execution", () => {
  expect(() => assertResearchEvidence(report.replace("= 4", "= 9"), [retrieved, retried])).toThrow(
    "does not match successful sandbox output",
  );
});

test("rejects a citation that was not fetched successfully", () => {
  expect(() =>
    assertResearchEvidence(report.replace("/facts>", "/unfetched>"), [retrieved, retried]),
  ).toThrow("URL that was not fetched successfully");
});

test("rejects links hidden outside the source list", () => {
  const uncitedLink = report.replace(
    "# Values",
    "# Values\n\n[Unverified data](https://example.org/unfetched)",
  );
  expect(() => assertResearchEvidence(uncitedLink, [retrieved, retried])).toThrow(
    "URLs must be listed under Sources",
  );
});

test("accepts the original sandbox calculation with its fetched URL after a failed attempt", () => {
  assertResearchEvidence(report, [retrieved, retried]);
  expect(() =>
    assertResearchEvidence(report.replace("example.org", "EXAMPLE.ORG"), [retrieved, retried]),
  ).not.toThrow();
});
