import type {
  CompletionModelControls,
  CompletionRequest,
  StreamingCompletionModel,
} from "@anvia/core/completion";
import { createRedactor } from "@anvia/core/redaction";

export const redactor = createRedactor();

export function redactCompletionRequest(request: CompletionRequest): CompletionRequest {
  return {
    ...request,
    instructions:
      request.instructions === undefined ? undefined : redactor.redactString(request.instructions),
    chatHistory: redactor.redactMessages(request.chatHistory),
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
