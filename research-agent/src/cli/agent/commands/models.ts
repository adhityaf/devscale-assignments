import { log } from "@clack/prompts";
import {
  ALLOWED_MODELS,
  getModelInventory,
  isAllowedModel,
  resolveModel,
} from "../../../providers/models.ts";
import { AGENT_MODEL, appLog } from "../context.ts";

export async function showModels() {
  const { listed, allowed, missing } = await getModelInventory();
  log.info(
    `listModels(): ${listed.length} models available at the provider; ${allowed.length} pass the allow-list.`,
  );
  console.table(
    allowed.map((model) => ({
      id: model.id,
      ownedBy: model.ownedBy ?? "-",
      contextLength: model.contextLength ?? "-",
      allowedEfforts: isAllowedModel(model.id) ? ALLOWED_MODELS[model.id].join(", ") : "-",
    })),
  );

  if (missing.length > 0)
    log.warn(`In the allow-list but not at the provider: ${missing.join(", ")}`);

  const { model, modelId } = await resolveModel(AGENT_MODEL, "low");
  const effortControl = model.controls?.reasoningEffort;
  log.success(
    `AGENT_MODEL=${modelId} passed the guard. reasoningEffort options: ${effortControl?.options.join(", ") ?? "-"} · default: ${effortControl?.defaultValue ?? "(provider default)"}`,
  );
  appLog.info("models listed", {
    listed: listed.length,
    allowed: allowed.map((entry) => entry.id),
    missing,
    agentModel: modelId,
  });

  const blocked = listed.find((listedModel) => !isAllowedModel(listedModel.id));

  if (blocked) {
    try {
      await resolveModel(blocked.id, "low");
    } catch (error) {
      log.warn(
        `Example of a model rejected by the guard: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
