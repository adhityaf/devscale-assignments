import type { OpenAIClient } from "@anvia/openai";
import { ModelListingError, type ListedModel } from "@anvia/core/model-listing";
import { createGatewayClient } from "./gateway-connection.ts";

let client: OpenAIClient | undefined;
export function gatewayClient() {
  return (client ??= createGatewayClient());
}

function listingHint(statusCode: number | undefined) {
  if (statusCode === 401 || statusCode === 403) return " Check API_KEY in .env.";

  if (statusCode === undefined) return " Check BASE_URL and the network connection.";

  return "";
}

function describeListingError(error: unknown) {
  if (!(error instanceof ModelListingError)) return error;

  const where = [error.provider, error.statusCode].filter((part) => part !== undefined).join(" ");
  const hint = listingHint(error.statusCode);
  return new Error(`listModels() failed${where ? ` (${where})` : ""}: ${error.message}.${hint}`, {
    cause: error,
  });
}

let listing: Promise<ListedModel[]> | undefined;

export function listGatewayModels(): Promise<ListedModel[]> {
  listing ??= gatewayClient()
    .listModels()
    .then(
      ({ data }) => data,
      (error: unknown) => {
        listing = undefined;
        throw describeListingError(error);
      },
    );
  return listing;
}
