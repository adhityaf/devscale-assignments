export const topicScoring = {
  weights: { focus: 35, object: 30, method: 20, context: 15 },
  relevantThreshold: 0.75,
  partialThreshold: 0.5,
  minimumCoverage: 0.6,
  version: "weighted-v1",
} as const;

export const topicAspects = ["focus", "object", "method", "context"] as const;

type AspectStatus = "match" | "mismatch" | "not_stated" | "not_applicable";

export type TopicAssessment = {
  relevanceScore: number | null;
  evidenceCoverage: number;
  relevance: "relevant" | "partially_relevant" | "not_relevant" | "insufficient_information";
  reason: string;
  recommendation: string;
  focusScore: number | null;
  focusRequirement: string | null;
  focusCoverage: string | null;
  focusEvidenceId: number | null;
  focusEvidence: string | null;
  focusStatus: AspectStatus;
  objectScore: number | null;
  objectRequirement: string | null;
  objectCoverage: string | null;
  objectEvidenceId: number | null;
  objectEvidence: string | null;
  objectStatus: AspectStatus;
  methodScore: number | null;
  methodRequirement: string | null;
  methodCoverage: string | null;
  methodEvidenceId: number | null;
  methodEvidence: string | null;
  methodStatus: AspectStatus;
  contextScore: number | null;
  contextRequirement: string | null;
  contextCoverage: string | null;
  contextEvidenceId: number | null;
  contextEvidence: string | null;
  contextStatus: AspectStatus;
};
