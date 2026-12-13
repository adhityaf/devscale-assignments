import { tavily, type WebSearchProvider } from "@anvia/extensions/tools/web-search";
import { z } from "zod";

const wikipediaResults = z.object({
  pages: z.array(z.object({ title: z.string(), key: z.string(), excerpt: z.string().nullable() })),
});

export function createSearchProvider(apiKey = Bun.env.TAVILY_API_KEY): WebSearchProvider {
  if (apiKey?.trim()) return tavily({ apiKey: apiKey.trim(), timeoutMs: 15_000 });

  return {
    name: "wikipedia",
    async search({ query, maxResults, abortSignal }) {
      const url = new URL("https://en.wikipedia.org/w/rest.php/v1/search/page");
      url.search = new URLSearchParams({ q: query, limit: String(maxResults) }).toString();
      const timeout = AbortSignal.timeout(15_000);
      const response = await fetch(url, {
        headers: {
          accept: "application/json",
          "user-agent":
            "DevscaleResearchAgent/1.0 (https://github.com/adhityaf/devscale-assignments)",
        },
        signal: abortSignal ? AbortSignal.any([abortSignal, timeout]) : timeout,
      });

      if (!response.ok) throw new Error(`Wikipedia search returned HTTP ${response.status}.`);

      const { pages } = wikipediaResults.parse(await response.json());
      return {
        results: pages.map(({ title, key, excerpt }) => ({
          title,
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(key)}`,
          snippet: excerpt?.replace(/<[^>]*>/g, "") ?? "",
        })),
      };
    },
  };
}
