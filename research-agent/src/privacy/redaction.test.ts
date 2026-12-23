import { describe, expect, test } from "bun:test";
import type {
  CompletionModelStreamEvent,
  CompletionRequest,
  CompletionResponse,
  StreamingCompletionModel,
} from "@anvia/core/completion";
import { withPiiRedaction } from "./redaction.ts";

const EMAIL = "jane.doe@example.com";
const KEY = "sk-abcdefghijklmnopqrstuv";

function recordingModel() {
  const sent: CompletionRequest[] = [];
  const response: CompletionResponse = {
    choice: [],
    usage: {
      inputTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      cachedInputTokens: 0,
      cacheCreationInputTokens: 0,
    },
    rawResponse: null,
  };
  const model: StreamingCompletionModel = {
    provider: "fake",
    modelId: "fake-model",
    capabilities: {
      streaming: true,
      tools: true,
      toolChoice: true,
      imageInput: false,
      documentInput: false,
      outputSchema: false,
      reasoning: false,
    },
    completion: async (request) => {
      sent.push(request);
      return response;
    },
    async *streamCompletion(request): AsyncIterable<CompletionModelStreamEvent> {
      sent.push(request);
      yield { type: "final", response };
    },
  };
  return { model, sent };
}

const request: CompletionRequest = {
  instructions: `Escalations go to ${EMAIL}.`,
  chatHistory: [
    { role: "user", content: `Find the abstract that mentions ${EMAIL}, key ${KEY}, abstract 3.` },
    {
      role: "assistant",
      content: [
        {
          type: "tool-call",
          toolCallId: "call_1",
          toolName: "search_abstracts",
          input: { query: EMAIL },
        },
      ],
    },
    {
      role: "tool",
      content: [
        {
          type: "tool-result",
          toolCallId: "call_1",
          toolName: "search_abstracts",
          output: { type: "json", value: { ok: true, preview: `Contact ${EMAIL}` } },
        },
      ],
    },
  ],
  documents: [],
  tools: [],
};

describe("withPiiRedaction", () => {
  test("strips PII from instructions, user text, tool calls, and tool results before completion", async () => {
    const { model, sent } = recordingModel();

    await withPiiRedaction(model).completion(request);

    const outgoing = JSON.stringify(sent[0]);
    expect(outgoing).not.toContain(EMAIL);
    expect(outgoing).not.toContain(KEY);
    expect(outgoing).toContain("abstract 3");
    expect(outgoing).toContain('"toolCallId":"call_1"');
    expect(JSON.stringify(request)).toContain(EMAIL);
  });

  test("strips PII before streaming", async () => {
    const { model, sent } = recordingModel();

    for await (const event of withPiiRedaction(model).streamCompletion(request)) {
      expect(event.type).toBe("final");
    }

    expect(JSON.stringify(sent[0])).not.toContain(EMAIL);
  });

  test("keeps canonical OpenAlex citations while removing the same digits as a phone number", async () => {
    const { model, sent } = recordingModel();
    const citation = "<https://openalex.org/W7160377893>";
    await withPiiRedaction(model).completion({
      ...request,
      chatHistory: [{ role: "user", content: `${citation} Call 7160377893 now` }],
    });
    expect(sent[0]?.chatHistory[0]?.content).toBe(`${citation} Call <redacted> now`);
  });
});
