import { webSearch, type WebSearchProvider } from "@anvia/extensions/tools/web-search";
import { webFetch } from "@anvia/extensions/tools/web-fetch";
import { z } from "zod";
import type { AcademicPaper, ResearchOptions } from "../../db/academic.ts";

const origin = "https://api.openalex.org";
const workId = z.string().regex(/^https:\/\/openalex\.org\/W\d+$/);
const searchResults = z.object({
  results: z.array(z.object({ id: workId, title: z.string().nullable() })),
});
const record = z.object({
  id: workId,
  title: z.string().trim().min(1),
  publication_year: z.number().int().nullable(),
  doi: z.string().nullish(),
  primary_location: z
    .object({ source: z.object({ display_name: z.string().nullable() }).nullish() })
    .nullish(),
  best_oa_location: z.object({ is_oa: z.boolean(), pdf_url: z.string().nullish() }).nullish(),
  authorships: z.array(z.object({ author: z.object({ display_name: z.string().nullable() }) })),
  abstract_inverted_index: z.record(z.string(), z.array(z.number().int().nonnegative().max(19999))),
});

export type ParsedWork = { paper: AcademicPaper; authors: string[] };
export type FetchWorks = (ids: readonly string[], signal: AbortSignal) => Promise<ParsedWork[]>;
export function parseWorks(body: unknown, ids: readonly string[]): ParsedWork[] {
  const found = new Map<string, { paper: AcademicPaper; authors: string[] }>();
  for (const item of z.object({ results: z.array(z.unknown()) }).parse(body).results) {
    const parsed = record.safeParse(item);

    if (!parsed.success) continue;

    const row = parsed.data;
    const externalId = row.id.slice(row.id.lastIndexOf("/") + 1);

    if (!ids.includes(externalId)) continue;

    const words: string[] = [];
    let count = 0;
    let valid = true;
    for (const [word, positions] of Object.entries(row.abstract_inverted_index)) {
      for (const position of positions) {
        if (words[position] !== undefined) valid = false;

        words[position] = word;
        count++;
      }
    }

    if (!valid || count !== words.length) continue;

    const abstract = words.join(" ").trim();

    if (!abstract || abstract.length > 100000) continue;

    const location = row.best_oa_location;
    const paper = {
      source: "openalex",
      externalId,
      title: row.title,
      abstract,
      doi:
        row.doi
          ?.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
          .trim()
          .toLowerCase() || null,
      year: row.publication_year,
      venue: row.primary_location?.source?.display_name ?? null,
      url: row.id,
      pdfUrl: location?.is_oa && location.pdf_url?.startsWith("https://") ? location.pdf_url : null,
    };
    const authors = row.authorships.flatMap(({ author }) =>
      author.display_name ? [author.display_name] : [],
    );
    found.set(externalId, { paper, authors });
  }
  return ids.flatMap((id) => found.get(id) ?? []);
}

function wait(ms: number, signal?: AbortSignal) {
  const { promise, resolve, reject } = Promise.withResolvers<void>();

  if (signal?.aborted) {
    reject(signal.reason);
    return promise;
  }

  const abort = () => {
    clearTimeout(timer);
    reject(signal?.reason);
  };
  const timer = setTimeout(() => {
    signal?.removeEventListener("abort", abort);
    resolve();
  }, ms);
  signal?.addEventListener("abort", abort, { once: true });
  return promise;
}

const rateLimitBody = z.object({ retryAfter: z.number().positive() });

function retryAfterMs(content: string) {
  try {
    const parsed = rateLimitBody.safeParse(JSON.parse(content));
    return parsed.success ? parsed.data.retryAfter * 1000 : null;
  } catch {
    return null;
  }
}

async function request(params: URLSearchParams, abortSignal?: AbortSignal) {
  const key = Bun.env.OPENALEX_API_KEY?.trim();

  if (key) params.set("api_key", key);

  const [fetchTool] = webFetch({
    allowedOrigins: [origin],
    maxRedirects: 0,
    maxBytes: 4_000_000,
    maxChars: 4_000_000,
    timeoutMs: 22000,
  }).tools;

  if (!fetchTool) throw new Error("Academic web_fetch unavailable.");

  for (let attempt = 1; ; attempt++) {
    let page: unknown;
    try {
      page = await fetchTool.call(
        { url: `${origin}/works?${params}`, format: "raw" },
        { abortSignal },
      );
    } catch (error: unknown) {
      abortSignal?.throwIfAborted();
      throw new Error("Cannot reach OpenAlex.", { cause: error });
    }
    const { status, truncated, content } = z
      .object({ status: z.number(), truncated: z.boolean(), content: z.string() })
      .parse(page);

    if (status === 200 && !truncated) return JSON.parse(content) as unknown;

    const retryable = status === 429 || status >= 500;

    if (!retryable || attempt >= 4)
      throw new Error(`OpenAlex HTTP ${status}${truncated ? " (truncated)" : ""}`);

    await wait(retryAfterMs(content) ?? 3000 * attempt, abortSignal);
  }
}

export type SearchCandidate = { externalId: string; title: string };
export type AcademicSearchPage = { candidates: SearchCandidate[]; hasMore: boolean };
export type AcademicSearch = (
  query: string,
  page: number,
  signal: AbortSignal,
) => Promise<AcademicSearchPage>;

function searchTerms(query: string) {
  const terms = query.replace(/[^\p{L}\p{N} .+-]+/gu, " ").trim();

  if (!terms) throw new Error("Search requires academic keywords.");

  return terms;
}

export function publicationDateRange(
  options: Pick<ResearchOptions, "yearFrom" | "yearTo">,
  today = new Date(),
) {
  const month = today.getMonth() + 1;
  const day = today.getDate();
  const dateFor = (year: number) => {
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const clamped = Math.min(day, lastDay);
    return `${year}-${String(month).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`;
  };
  return {
    from: options.yearFrom === null ? null : dateFor(options.yearFrom),
    to: options.yearTo === null ? null : dateFor(options.yearTo),
  };
}

export function publicationFilter(options: ResearchOptions, today = new Date()) {
  const filter = ["has_abstract:true"];
  const dates = publicationDateRange(options, today);

  if (dates.from) filter.push(`from_publication_date:${dates.from}`);

  if (dates.to) filter.push(`to_publication_date:${dates.to}`);

  return filter;
}

export function academicSearch(options: ResearchOptions): AcademicSearch {
  const filter = publicationFilter(options);
  const pageSize = 20;
  const provider: WebSearchProvider = {
    name: "OpenAlex",
    async search({ query, maxResults, abortSignal }) {
      const terms = searchTerms(query);
      const params = new URLSearchParams({
        filter: [...filter, `title_and_abstract.search:${terms}`].join(","),
        select: "id,title",
        per_page: String(maxResults),
      });
      const { results } = searchResults.parse(await request(params, abortSignal));
      return {
        results: results.flatMap(({ title, id }) =>
          title ? [{ title, url: id, snippet: title }] : [],
        ),
      };
    },
  };
  const [search] = webSearch({ provider, maxResults: pageSize, maxResultsLimit: pageSize }).tools;

  if (!search) throw new Error("Academic web_search unavailable.");

  return async (query, page, signal) => {
    const terms = searchTerms(query);

    if (page === 1) {
      const data = await search.call({ query, maxResults: pageSize }, { abortSignal: signal });
      const parsed = z
        .object({ results: z.array(z.object({ url: workId, title: z.string() })) })
        .parse(data);
      return {
        candidates: parsed.results.map(({ url, title }) => ({
          externalId: url.slice(url.lastIndexOf("/") + 1),
          title,
        })),
        hasMore: parsed.results.length === pageSize,
      };
    }

    const params = new URLSearchParams({
      filter: [...filter, `title_and_abstract.search:${terms}`].join(","),
      select: "id,title",
      per_page: String(pageSize),
      page: String(page),
    });
    const { results } = searchResults.parse(await request(params, signal));
    const candidates: SearchCandidate[] = [];

    for (const { id, title } of results) {
      if (title) candidates.push({ externalId: id.slice(id.lastIndexOf("/") + 1), title });
    }

    return { candidates, hasMore: results.length === pageSize };
  };
}

export async function fetchWorks(
  ids: readonly string[],
  signal: AbortSignal,
): Promise<ParsedWork[]> {
  const params = new URLSearchParams({
    filter: `openalex_id:${ids.join("|")}`,
    per_page: String(ids.length),
    select:
      "id,title,doi,publication_year,primary_location,best_oa_location,authorships,abstract_inverted_index",
  });
  return parseWorks(await request(params, signal), ids);
}
