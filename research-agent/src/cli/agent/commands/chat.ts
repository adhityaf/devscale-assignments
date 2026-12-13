import { confirm, log, note, text } from "@clack/prompts";
import { createResearchAgent, type ResearchAgent } from "../../../agent/research-agent.ts";
import { createResearchTools, type ToolSpan } from "../../../agent/tools/research-tools.ts";
import { writeAudit } from "../../../loggers/audit-logger.ts";
import { lens } from "../../../observability/lens.ts";
import { resolveModel } from "../../../providers/models.ts";
import {
  AGENT_MODEL,
  answer,
  appLog,
  AUDIT,
  LOOKUP_LATENCY_MS,
  logRun,
  requireTty,
  traceContext,
  withAbort,
} from "../context.ts";

type ResearchRunOptions = Parameters<ResearchAgent["stream"]>[0];

async function streamRun(agent: ResearchAgent, options: ResearchRunOptions) {
  return withAbort(async (abortSignal) => {
    const stream = agent.stream({ ...options, abortSignal });
    let midLine = false;
    const line = (output: string) => {
      process.stdout.write(`${midLine ? "\n" : ""}${output}\n`);
      midLine = false;
    };
    for await (const event of stream) {
      switch (event.type) {
        case "turn_start":
          line(`[turn ${event.turn}]`);
          break;
        case "tool_call":
          line(`  -> call ${event.toolCall.toolName} ${JSON.stringify(event.toolCall.input)}`);
          break;
        case "tool_result":
          line(`  <- result ${event.toolName}`);
          break;
        case "text_delta":
          process.stdout.write(event.delta);
          midLine = true;
          break;
      }
    }

    if (midLine) process.stdout.write("\n");

    return stream.result;
  });
}

export async function chat() {
  requireTty();
  const { model, modelId, effort } = await resolveModel(AGENT_MODEL, "low");
  const spans: ToolSpan[] = [];
  const agent = createResearchAgent({
    id: "research-chat",
    model,
    effort,
    tools: createResearchTools({ lookupLatencyMs: LOOKUP_LATENCY_MS, spans, audit: AUDIT }),
  });
  log.info("Ask something about the stored abstracts. Leave empty and press Enter to go back.");

  while (true) {
    const prompt = (
      await answer(text({ message: "Question", placeholder: "Compare abstracts 1 and 3" }))
    ).trim();

    if (!prompt) return;

    spans.length = 0;
    const trace = traceContext("research-chat", { model: modelId, effort });

    let outcome = await streamRun(agent, { prompt, toolConcurrency: 3, trace });
    while (outcome.type === "interaction") {
      const request = outcome.interaction;

      if (request.type !== "tool-approval")
        throw new Error(`Interaction ${request.type} is not supported.`);

      const details = [request.reason, `Arguments: ${JSON.stringify(request.input)}`]
        .filter(Boolean)
        .join("\n\n");
      note(details, `Agent requests approval: ${request.toolName}`);
      const approved = await answer(
        confirm({ message: "Allow this tool to run?", initialValue: false }),
      );
      let reason: string | undefined;

      if (!approved) {
        const userReason = (
          await answer(
            text({
              message: "Reason for rejecting (optional)",
              placeholder: "Press Enter to skip",
            }),
          )
        ).trim();
        reason = `The user rejected ${request.toolName} ${JSON.stringify(request.input)}${userReason ? `: ${userReason}` : ""}. Do not try again in this conversation unless the user asks again.`;
      }

      writeAudit({
        ...AUDIT,
        event: "approval_decision",
        tool: request.toolName,
        args: request.input,
        outcome: approved ? "approved" : "rejected",
        reason,
        toolCallId: request.toolCallId,
        traceId: outcome.trace?.traceId,
      });
      appLog.info("approval decided", {
        tool: request.toolName,
        approved,
        toolCallId: request.toolCallId,
        traceId: outcome.trace?.traceId,
      });
      const { continuation } = outcome;
      const resumeTrace = { ...trace, traceId: outcome.trace?.traceId };
      outcome = await streamRun(agent, {
        continuation,
        response: { type: "tool-approval", approved, reason },
        toolConcurrency: 3,
        trace: resumeTrace,
      });
    }

    const toolTimings = spans.map(
      (span) =>
        `${span.tool} ${JSON.stringify(span.input)} ${Math.round(span.endedAt - span.startedAt)} ms`,
    );

    if (toolTimings.length > 0) log.step(`Tool timings: ${toolTimings.join(" · ")}`);

    logRun("chat run finished", outcome, { model: modelId, effort, toolCalls: spans.length });

    if (outcome.type === "blocked") {
      log.warn(`Blocked by guardrail (${outcome.stage}): ${outcome.reason}`);
      continue;
    }

    const traceId = outcome.trace?.traceId;
    const { totalTokens, cachedInputTokens } = outcome.usage;
    log.info(
      `tokens: ${totalTokens} (cached: ${cachedInputTokens}) · traceId: ${traceId ?? "(Lens disabled)"}`,
    );

    if (traceId) {
      const helpful = await answer(confirm({ message: "Was this answer helpful?" }));
      await lens.score({
        traceId,
        name: "user-feedback",
        value: helpful ? 1 : 0,
        dataType: "BOOLEAN",
        source: "end_user",
      });
      appLog.info("user feedback scored", { traceId, helpful });
      await lens.flush();
    }
  }
}
