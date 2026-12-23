import { expect, test } from "bun:test";
import type { CompletionModel, CompletionRequest } from "@anvia/core/completion";
import { humanizeAssessment, humanizeProse, missingProtectedContent } from "./humanize-prose.ts";
import { classifyTopic, relevanceSchema } from "./topic-relevance.ts";

function completion(text: string) {
  return {
    choice: [{ type: "text" as const, text }],
    usage: {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      cachedInputTokens: 0,
      cacheCreationInputTokens: 0,
    },
    rawResponse: null,
  };
}

function model(reply: (request: CompletionRequest) => string): CompletionModel {
  return {
    provider: "test",
    modelId: "test",
    capabilities: {
      streaming: false,
      tools: false,
      toolChoice: false,
      imageInput: false,
      documentInput: false,
      outputSchema: true,
      reasoning: false,
    },
    completion: async (request) => completion(reply(request)),
  };
}

test("protected tokens must survive a rewrite", () => {
  const original = 'See https://example.org/paper and P7 S2 at 92.5%: "exact quote".';
  expect(missingProtectedContent(original, original)).toEqual([]);
  expect(missingProtectedContent(original, "See P7 S2 at 92.5%.")).toEqual([
    "https://example.org/paper",
    '"exact quote"',
  ]);
});

test("humanizeProse loads the skill and keeps the requested language", async () => {
  const requests: CompletionRequest[] = [];
  const fake = model((request) => {
    requests.push(request);
    return JSON.stringify({ text: "Hasilnya jelas." });
  });
  const result = await humanizeProse(fake, "The result is clear.", { language: "id" });
  expect(result).toBe("Hasilnya jelas.");
  expect(requests[0]?.instructions).toContain("# Humanizer");
  expect(requests[0]?.instructions).toContain("Indonesian");
  expect(requests[0]?.instructions).toContain("translate it faithfully into Indonesian");
  expect(requests[0]?.chatHistory[0]?.content).toBe(
    JSON.stringify({ text: "The result is clear." }),
  );
});

test("humanizeJson rejects rewrites that drop protected tokens", async () => {
  const fake = model(() => JSON.stringify({ text: "Ringkas." }));
  await expect(humanizeProse(fake, "Cite P3 at 50%.")).rejects.toThrow("dropped protected content");
});

test("humanizeAssessment rewrites prose but keeps scores and evidence", async () => {
  const assessment = classifyTopic(
    relevanceSchema.parse({
      reason: "The study tests the topic.",
      recommendation: "Read the paper.",
      focusRequirement: "Topic",
      focusCoverage: "Tests topic",
      focusScore: 1,
      focusEvidenceId: 1,
      objectRequirement: null,
      objectCoverage: null,
      objectScore: null,
      objectEvidenceId: null,
      methodRequirement: null,
      methodCoverage: null,
      methodScore: null,
      methodEvidenceId: null,
      contextRequirement: null,
      contextCoverage: null,
      contextScore: null,
      contextEvidenceId: null,
    }),
    ["We test the topic."],
  );
  const fake = model(() =>
    JSON.stringify({
      reason: "This study tests the topic.",
      recommendation: "Read the paper for details.",
      focusCoverage: "Tests the topic",
      objectCoverage: null,
      methodCoverage: null,
      contextCoverage: null,
    }),
  );
  const result = await humanizeAssessment(fake, assessment);
  expect(result.reason).toBe("This study tests the topic.");
  expect(result.recommendation).toBe("Read the paper for details.");
  expect(result.focusScore).toBe(assessment.focusScore);
  expect(result.focusEvidence).toBe(assessment.focusEvidence);
  expect(result.relevance).toBe(assessment.relevance);
});

test("secret guardrail blocks credentials before the model is called", async () => {
  let calls = 0;
  const fake = model(() => {
    calls++;
    return JSON.stringify({ text: "ok" });
  });
  await expect(humanizeProse(fake, "Use sk-abcdefghijklmnop to authenticate.")).rejects.toThrow(
    "secret leak guardrail",
  );
  expect(calls).toBe(0);
});
