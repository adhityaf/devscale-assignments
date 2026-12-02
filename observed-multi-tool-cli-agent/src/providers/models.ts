import type { ReasoningEffortControls } from "@anvia/core/completion";
import type { ListedModel } from "@anvia/core/model-listing";
import type { OpenAICompletionModel } from "@anvia/openai";
import { withPiiRedaction } from "../privacy/redaction.ts";
import { DEEPSEEK_MODELS } from "./deepseek.ts";
import { gatewayClient, listGatewayModels } from "./gateway.ts";
import { GPT_MODELS } from "./openai.ts";

export const ALLOWED_MODELS = { ...GPT_MODELS, ...DEEPSEEK_MODELS };

export type AllowedModel = keyof typeof ALLOWED_MODELS;
export type Effort = (typeof ALLOWED_MODELS)[AllowedModel][number];
export type ResearchModel = OpenAICompletionModel<ReasoningEffortControls<Effort>>;

export const COMPARISON_MODELS: readonly AllowedModel[] = ["gpt-6-luna", "deepseek-v4.1-flash"];

export function isAllowedModel(modelId: string): modelId is AllowedModel {
  return Object.hasOwn(ALLOWED_MODELS, modelId);
}

export function createModel(modelId: AllowedModel): ResearchModel {
  return withPiiRedaction(
    gatewayClient.completionModel({
      modelId,
      api: "chat",
      controls: {
        reasoningEffort: {
          type: "select",
          label: "Reasoning effort",
          options: ALLOWED_MODELS[modelId],
        },
      },
    }),
  );
}

export type ModelInventory = {
  listed: ListedModel[];
  allowed: ListedModel[];
  missing: AllowedModel[];
};

export async function getModelInventory(): Promise<ModelInventory> {
  const listed = await listGatewayModels();
  return {
    listed,
    allowed: listed.filter((model) => isAllowedModel(model.id)),
    missing: (Object.keys(ALLOWED_MODELS) as AllowedModel[]).filter(
      (id) => !listed.some((model) => model.id === id),
    ),
  };
}

async function assertListed(modelId: AllowedModel) {
  const listed = await listGatewayModels();

  if (!listed.some((model) => model.id === modelId)) {
    throw new Error(`Model ${modelId} is in the allow-list but not available at the provider.`);
  }
}

export async function resolveModel(modelId: string, effort: string) {
  if (!isAllowedModel(modelId)) {
    throw new Error(
      `Model is not in the allow-list: ${modelId}. Options: ${Object.keys(ALLOWED_MODELS).join(", ")}`,
    );
  }

  const efforts: readonly string[] = ALLOWED_MODELS[modelId];

  if (!efforts.includes(effort)) {
    throw new Error(
      `Reasoning effort "${effort}" is not allowed for ${modelId}. Options: ${efforts.join(", ")}`,
    );
  }

  await assertListed(modelId);

  return { modelId, effort: effort as Effort, model: createModel(modelId) };
}

export async function resolveListedModel(modelId: AllowedModel): Promise<ResearchModel> {
  await assertListed(modelId);

  return createModel(modelId);
}

export const pipelineModel = createModel("gpt-6-luna");
