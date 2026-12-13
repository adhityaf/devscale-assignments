import { OpenAIClient } from "@anvia/openai";
import { withPiiRedaction } from "../privacy/redaction.ts";

export function createGatewayClient() {
  const baseUrl = Bun.env.BASE_URL;
  const apiKey = Bun.env.API_KEY;

  if (!baseUrl || !apiKey) throw new Error("BASE_URL and API_KEY must be set in .env.");

  return new OpenAIClient({ baseUrl, apiKey });
}

export function createWebResearchModel() {
  const model = createGatewayClient().completionModel({
    api: "chat",
    modelId: Bun.env.RESEARCH_MODEL?.trim() || "gpt-6-luna",
  });
  return withPiiRedaction(model);
}
