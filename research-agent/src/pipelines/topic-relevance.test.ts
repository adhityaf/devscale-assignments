import { expect, test } from "bun:test";
import type { CompletionModel } from "@anvia/core/completion";
import { assessTitle } from "./match-topic.ts";
import { classifyTopic, relevanceSchema } from "./topic-relevance.ts";

const source = ["We evaluated protocol performance.", "The benchmark used 64 nodes."];

type Rating = number | null | "not_applicable";

function aspect(name: string, rating: Rating) {
  const scored = typeof rating === "number";
  return {
    [`${name}Requirement`]: rating === "not_applicable" ? null : name,
    [`${name}Coverage`]: scored ? "Protocol performance" : null,
    [`${name}Score`]: scored ? rating : null,
    [`${name}EvidenceId`]: scored ? 1 : null,
  };
}

function comparison(focus: Rating, object: Rating, method: Rating, context: Rating) {
  return relevanceSchema.parse({
    reason: "The abstract compares protocol performance.",
    recommendation: "Read the paper for details about the test environment.",
    ...aspect("focus", focus),
    ...aspect("object", object),
    ...aspect("method", method),
    ...aspect("context", context),
  });
}

test.each([
  { ratings: [1, 1, 1, 0.75], score: 0.9625, verdict: "relevant" },
  { ratings: [0.75, 0.5, 0.5, 1], score: 0.6625, verdict: "partially_relevant" },
  { ratings: [0, 0, 0.25, 1], score: 0.2, verdict: "not_relevant" },
  { ratings: [0.75, 0.75, 0.75, 0.75], score: 0.75, verdict: "relevant" },
  { ratings: [0.75, 0.75, 0.5, 1], score: 0.7375, verdict: "partially_relevant" },
  { ratings: [0.5, 0.5, 0.5, 0.5], score: 0.5, verdict: "partially_relevant" },
  { ratings: [0.5, 0.5, 0.25, 0.75], score: 0.4875, verdict: "not_relevant" },
  { ratings: [0, 0, 0, 0], score: 0, verdict: "not_relevant" },
] as const)("classifies $score as $verdict", ({ ratings, score, verdict }) => {
  const [focus, object, method, context] = ratings;
  const result = classifyTopic(comparison(focus, object, method, context), source);
  expect(result.relevanceScore).toBe(score);
  expect(result.relevance).toBe(verdict);
  expect(result.evidenceCoverage).toBe(1);
});

test("excludes unrequested aspects and normalizes only over scored evidence", () => {
  const input = comparison(1, 0.5, null, "not_applicable");
  const result = classifyTopic({ ...input, objectEvidenceId: 2 }, source);
  expect(result).toMatchObject({
    focusScore: 1,
    focusStatus: "match",
    focusEvidence: "We evaluated protocol performance.",
    objectScore: 0.5,
    objectStatus: "match",
    objectEvidenceId: 2,
    objectEvidence: "The benchmark used 64 nodes.",
    methodScore: null,
    methodStatus: "not_stated",
    methodEvidence: null,
    contextScore: null,
    contextStatus: "not_applicable",
    contextEvidence: null,
  });
  expect(result.evidenceCoverage).toBe(65 / 85);
  expect(result.relevanceScore).toBe(50 / 65);
});

test("exactly 60% coverage suffices and zero counts as evidence", () => {
  const result = classifyTopic(comparison("not_applicable", 0, null, "not_applicable"), source);
  expect(result.evidenceCoverage).toBe(0.6);
  expect(result.relevanceScore).toBe(0);
  expect(result.relevance).toBe("not_relevant");
  expect(result.objectStatus).toBe("mismatch");
});

test("withholds the score below 60% coverage or without either central aspect", () => {
  for (const [input, coverage] of [
    [comparison(1, null, 1, null), 0.55],
    [comparison(null, null, null, 1), 0.15],
    [comparison("not_applicable", "not_applicable", 1, 1), 1],
    [comparison("not_applicable", "not_applicable", "not_applicable", "not_applicable"), 0],
  ] as const) {
    expect(classifyTopic(input, source)).toMatchObject({
      relevance: "insufficient_information",
      relevanceScore: null,
      evidenceCoverage: coverage,
    });
  }
});

test("rejects ratings outside the rubric and model-authored evidence quotes", () => {
  const input = comparison(0, 1, 1, 1);
  for (const focusScore of [-0.25, 0.6, 1.25, "0.75"]) {
    expect(relevanceSchema.safeParse({ ...input, focusScore }).success).toBe(false);
  }
  expect(relevanceSchema.safeParse({ ...input, focusEvidence: source[0] }).success).toBe(false);
  expect(relevanceSchema.safeParse({ ...input, focusEvidenceId: [1, 2] }).success).toBe(false);
});

test("rejects scored aspects without a real primary citation", () => {
  const input = comparison(0, 1, 1, 1);
  for (const focusEvidenceId of [null, 3]) {
    expect(() => classifyTopic({ ...input, focusEvidenceId }, source)).toThrow(/evidence/i);
  }
  expect(() => classifyTopic({ ...input, focusCoverage: null }, source)).toThrow(/coverage/i);
  expect(() => classifyTopic({ ...input, focusRequirement: null }, source)).toThrow(/requirement/i);
});

test("rejects evidence or coverage on an unscored aspect", () => {
  const input = comparison(null, 1, 1, 1);
  expect(() => classifyTopic({ ...input, focusEvidenceId: 1 }, source)).toThrow(/unscored focus/i);
  expect(() => classifyTopic({ ...input, focusCoverage: "Protocol performance" }, source)).toThrow(
    /unscored focus/i,
  );
});

test("assessment cites the numbered source verbatim even across paragraph breaks", async () => {
  const title = "Protocol performance benchmark";
  const evidence = "We measured latency at  64 nodes.";
  const abstract = `We introduced a protocol.\n\n${evidence}`;
  const modelOutput = {
    ...comparison(1, "not_applicable", "not_applicable", "not_applicable"),
    focusEvidenceId: 2,
  };
  const model: CompletionModel = {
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
    completion: async ({ chatHistory }) => {
      expect(chatHistory[0]?.content).toBe(
        JSON.stringify({ title, sourceSentences: `1. We introduced a protocol.\n2. ${evidence}` }),
      );
      return {
        choice: [{ type: "text", text: JSON.stringify(modelOutput) }],
        usage: {
          inputTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          cachedInputTokens: 0,
          cacheCreationInputTokens: 0,
        },
        rawResponse: null,
      };
    },
  };

  expect(await assessTitle(model, title, abstract)).toMatchObject({
    relevanceScore: 1,
    focusEvidenceId: 2,
    focusEvidence: evidence,
    focusStatus: "match",
  });

  const valid = model.completion;
  let attempts = 0;
  model.completion = async (request) => {
    const response = await valid(request);
    attempts++;

    if (attempts === 1) {
      response.choice = [
        {
          type: "text",
          text: JSON.stringify({ ...modelOutput, contextCoverage: "not specified" }),
        },
      ];
    }

    return response;
  };
  const corrected = await assessTitle(model, title, abstract);
  expect(corrected.focusEvidence).toBe(evidence);
  expect(corrected.contextCoverage).toBeNull();
  expect(attempts).toBe(2);
});
