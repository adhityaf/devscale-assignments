import type { Message } from "@anvia/core/completion";
import { z } from "zod";

const searchResult = z.object({ results: z.array(z.unknown()).min(1) });
const fetchedPage = z.object({
  status: z.number().int().min(200).max(299),
  url: z.url({ protocol: /^https?$/ }),
  content: z.string().trim().min(1),
});
const computation = z.object({
  exitCode: z.literal(0),
  timedOut: z.literal(false),
  stdout: z.string().trim().min(1),
});

export function assertResearchEvidence(markdown: string, messages: readonly Message[]): void {
  let searched = false;
  const fetched = new Set<string>();
  const calculations = new Set<string>();

  for (const message of messages) {
    if (message.role !== "tool") continue;

    for (const part of message.content) {
      if (part.type !== "tool-result" || part.output.type !== "json") continue;

      switch (part.toolName) {
        case "web_search":
          searched ||= searchResult.safeParse(part.output.value).success;
          break;
        case "web_fetch": {
          const page = fetchedPage.safeParse(part.output.value);

          if (page.success) fetched.add(new URL(page.data.url).href);

          break;
        }
        case "run_code": {
          const run = computation.safeParse(part.output.value);

          if (run.success) calculations.add(run.data.stdout);

          break;
        }
      }
    }
  }

  if (!searched) throw new Error("Research did not return any search results. No report saved.");

  const calculation = /^## Calculation\n\n```text\n([\s\S]+?)\n```$/m.exec(markdown)?.[1];

  if (!calculation || !calculations.has(calculation.trim())) {
    throw new Error(
      "Report calculation does not match successful sandbox output. No report saved.",
    );
  }

  const sources = /\n## Sources\n\n((?:- <https?:\/\/[^\s<>]+>\n?)+)$/.exec(markdown);

  if (!sources?.[1]) throw new Error("Report must list the fetched source URLs. No report saved.");

  if (/https?:\/\//i.test(markdown.slice(0, sources.index))) {
    throw new Error("Report URLs must be listed under Sources. No report saved.");
  }

  for (const [, url] of sources[1].matchAll(/<(https?:\/\/[^\s<>]+)>/g)) {
    if (!url || !fetched.has(new URL(url).href)) {
      throw new Error("Report cites a URL that was not fetched successfully. No report saved.");
    }
  }
}
