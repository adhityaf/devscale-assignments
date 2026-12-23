import type {
  CompletionModelControls,
  CompletionRequest,
  StreamingCompletionModel,
} from "@anvia/core/completion";
import { createRedactor, DEFAULT_PATTERNS } from "@anvia/core/redaction";

const modelRedactor = createRedactor({
  patterns: DEFAULT_PATTERNS.map((pattern) => {
    if (pattern.name !== "phone") return pattern;

    return {
      ...pattern,
      validate(match: string, offset: number, source: string) {
        const before = source.slice(Math.max(0, offset - 32), offset);

        if (
          before.endsWith("https://openalex.org/W") &&
          /^\d{9,11}$/.test(match) &&
          source[offset + match.length] === ">"
        )
          return false;

        return pattern.validate?.(match, offset, source) ?? true;
      },
    };
  }),
});

export const redactor = createRedactor();

export function redactCompletionRequest(request: CompletionRequest): CompletionRequest {
  return {
    ...request,
    instructions:
      request.instructions === undefined ? undefined : redactor.redactString(request.instructions),
    chatHistory: modelRedactor.redactMessages(request.chatHistory),
    documents: redactor.redactObject(request.documents),
  };
}

export function withPiiRedaction<RawResponse, Controls extends CompletionModelControls>(
  model: StreamingCompletionModel<RawResponse, Controls>,
): StreamingCompletionModel<RawResponse, Controls> {
  return {
    provider: model.provider,
    modelId: model.modelId,
    contextLimits: model.contextLimits,
    capabilities: model.capabilities,
    controls: model.controls,
    traceRequest: (request, options) =>
      model.traceRequest?.(redactCompletionRequest(request), options),
    completion: (request, options) => model.completion(redactCompletionRequest(request), options),
    streamCompletion: (request, options) =>
      model.streamCompletion(redactCompletionRequest(request), options),
  };
}
