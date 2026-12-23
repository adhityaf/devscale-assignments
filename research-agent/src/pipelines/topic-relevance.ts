import { z } from "zod";
import { topicAspects, topicScoring, type TopicAssessment } from "../domain/topic-scoring.ts";

const description = z.string().trim().min(1).nullable();
const score = z.literal([0, 0.25, 0.5, 0.75, 1]).nullable();
const evidenceId = z.number().int().positive().nullable();

export const relevanceSchema = z.strictObject({
  reason: z.string().trim().min(1),
  recommendation: z.string().trim().min(1),
  focusRequirement: description,
  focusCoverage: description,
  focusScore: score,
  focusEvidenceId: evidenceId,
  objectRequirement: description,
  objectCoverage: description,
  objectScore: score,
  objectEvidenceId: evidenceId,
  methodRequirement: description,
  methodCoverage: description,
  methodScore: score,
  methodEvidenceId: evidenceId,
  contextRequirement: description,
  contextCoverage: description,
  contextScore: score,
  contextEvidenceId: evidenceId,
});

type TopicComparison = z.infer<typeof relevanceSchema>;

function verdict(score: number): TopicAssessment["relevance"] {
  if (score >= topicScoring.relevantThreshold) return "relevant";

  if (score >= topicScoring.partialThreshold) return "partially_relevant";

  return "not_relevant";
}

export function classifyTopic(
  input: TopicComparison,
  sentences: readonly string[],
): TopicAssessment {
  const assessment: TopicAssessment = {
    ...input,
    relevance: "insufficient_information",
    relevanceScore: null,
    evidenceCoverage: 0,
    focusStatus: "not_applicable",
    focusEvidence: null,
    objectStatus: "not_applicable",
    objectEvidence: null,
    methodStatus: "not_applicable",
    methodEvidence: null,
    contextStatus: "not_applicable",
    contextEvidence: null,
  };
  let requiredWeight = 0;
  let scoredWeight = 0;
  let weightedSum = 0;

  for (const aspect of topicAspects) {
    const weight = topicScoring.weights[aspect];
    const requirement = input[`${aspect}Requirement`];
    const coverage = input[`${aspect}Coverage`];
    const score = input[`${aspect}Score`];
    const evidenceId = input[`${aspect}EvidenceId`];

    if (requirement !== null) {
      requiredWeight += weight;
      assessment[`${aspect}Status`] = "not_stated";
    }

    if (score === null) {
      if (coverage !== null || evidenceId !== null) {
        throw new Error(`Unscored ${aspect} cannot claim coverage or evidence`);
      }

      continue;
    }

    if (requirement === null) throw new Error(`Scored ${aspect} needs a title requirement`);

    if (coverage === null) throw new Error(`Scored ${aspect} needs abstract coverage`);

    if (evidenceId === null) throw new Error(`Scored ${aspect} needs an evidence ID`);

    const evidence = sentences[evidenceId - 1];

    if (!evidence) throw new Error(`Evidence ID ${evidenceId} was not found in the source`);

    assessment[`${aspect}Status`] = score === 0 ? "mismatch" : "match";
    assessment[`${aspect}Evidence`] = evidence;
    scoredWeight += weight;
    weightedSum += weight * score;
  }

  assessment.evidenceCoverage = requiredWeight === 0 ? 0 : scoredWeight / requiredWeight;
  const hasCentralEvidence = input.focusScore !== null || input.objectScore !== null;

  if (hasCentralEvidence && assessment.evidenceCoverage >= topicScoring.minimumCoverage) {
    assessment.relevanceScore = weightedSum / scoredWeight;
    assessment.relevance = verdict(assessment.relevanceScore);
  }

  return assessment;
}
