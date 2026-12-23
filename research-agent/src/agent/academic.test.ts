import type { CompletionModel } from "@anvia/core/completion";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beginResearch, openWorkspace } from "../db/academic.ts";
import { discovery, outcomeExcerpt } from "./paper-collection.ts";
import { parseWorks, publicationDateRange, publicationFilter } from "./tools/openalex.ts";
import { calculateStatistics, renderReport, selectGap } from "./literature.ts";
import { classifyTopic } from "../pipelines/topic-relevance.ts";
import { nextPdfNumber, pdfAddress } from "./tools/paper-pdf.ts";

test("PDF files are numbered sequentially instead of using paper IDs", async () => {
  const folder = mkdtempSync(join(tmpdir(), "academic-pdfs-"));
  try {
    writeFileSync(join(folder, "paper-1.pdf"), "");
    writeFileSync(join(folder, "paper-8.pdf"), "");
    expect(await nextPdfNumber(folder)).toBe(2);
    writeFileSync(join(folder, "paper-2.pdf"), "");
    expect(await nextPdfNumber(folder)).toBe(3);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("date bounds keep the current month and day for each selected year", () => {
  const options = {
    title: "Topic",
    limit: 5,
    yearFrom: 2021,
    yearTo: 2026,
    language: "en" as const,
    downloadPdf: true,
  };
  const today = new Date(2026, 11, 22);
  expect(publicationDateRange(options, today)).toEqual({
    from: "2021-12-22",
    to: "2026-12-22",
  });
  expect(publicationFilter(options, today)).toEqual([
    "has_abstract:true",
    "from_publication_date:2021-12-22",
    "to_publication_date:2026-12-22",
  ]);
  expect(
    publicationFilter({ ...options, yearFrom: 2024, yearTo: 2025 }, new Date(2024, 1, 29)),
  ).toEqual([
    "has_abstract:true",
    "from_publication_date:2024-02-29",
    "to_publication_date:2025-02-28",
  ]);
});

test("discovery keeps fetching candidate pages until the target is reached", async () => {
  const root = mkdtempSync(join(tmpdir(), "academic-discovery-"));
  const db = openWorkspace(root);
  const options = {
    title: "Protocol performance",
    limit: 5,
    yearFrom: 2021,
    yearTo: 2026,
    language: "en" as const,
    downloadPdf: false,
  };
  const runId = beginResearch(db, options, "discovery", "test");
  const pages: Record<
    string,
    { candidates: { externalId: string; title: string }[]; hasMore: boolean }
  > = {
    "query:1": {
      candidates: [
        { externalId: "W1", title: "First" },
        { externalId: "W2", title: "Second" },
      ],
      hasMore: true,
    },
    "query:2": {
      candidates: [
        { externalId: "W3", title: "Third" },
        { externalId: "W4", title: "Fourth" },
      ],
      hasMore: true,
    },
    "query:3": {
      candidates: [
        { externalId: "W5", title: "Fifth" },
        { externalId: "W6", title: "Sixth" },
      ],
      hasMore: false,
    },
  };
  const seenPages: string[] = [];
  const model = {} as CompletionModel;
  const workflow = discovery(
    { db, root, runId, options, model, signal: new AbortController().signal },
    {
      search: async (query, page) => {
        const key = `${query}:${page}`;
        seenPages.push(key);
        return pages[key] ?? { candidates: [], hasMore: false };
      },
      fetchWorks: async (ids) =>
        ids.map((id) => ({
          paper: {
            source: "openalex",
            externalId: id,
            doi: null,
            title: `Paper ${id}`,
            year: 2024,
            venue: null,
            url: `https://openalex.org/${id}`,
            pdfUrl: null,
            abstract: `Abstract for ${id}.`,
          },
          authors: [],
        })),
      extractFields: async (_, abstract) => {
        if (abstract.includes("W2")) throw new Error("extraction failed");

        return {
          background: null,
          objective: null,
          methodology: null,
          results: null,
          conclusion: null,
          keywords: null,
        };
      },
      log: () => {},
    },
  );
  await workflow.search("query", "related");
  const result = await workflow.importPapers();
  expect(result.imported).toBe(5);
  expect(seenPages).toEqual(["query:1", "related:1", "query:2", "query:3"]);
  expect(db.query("SELECT external_id FROM papers ORDER BY id").values()).toEqual([
    ["W1"],
    ["W3"],
    ["W4"],
    ["W5"],
    ["W6"],
  ]);
  db.close();
  rmSync(root, { recursive: true, force: true });
});

const work = {
  id: "https://openalex.org/W789",
  title: "Network latency",
  doi: "https://doi.org/10.1234/ABC",
  publication_year: 2025,
  authorships: [{ author: { display_name: "Ada" } }],
  primary_location: null,
  best_oa_location: { is_oa: false, pdf_url: "https://example.org/file.pdf" },
  abstract_inverted_index: { fast: [1, 3], Networks: [0], are: [2] },
};

test("discovery accepts only fetched, requested works in rank order and restores sentence order", () => {
  const other = { ...work, id: "https://openalex.org/W555", abstract_inverted_index: null };
  const result = parseWorks(
    { results: [other, work, { ...work, id: "https://openalex.org/W222" }] },
    ["W555", "W789"],
  );
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({
    authors: ["Ada"],
    paper: {
      externalId: "W789",
      abstract: "Networks fast are fast",
      doi: "10.1234/abc",
      pdfUrl: null,
    },
  });
});

test("invalid or sparse inverted indexes never become evidence", () => {
  for (const index of [{ x: [1000001] }, { x: [0, 2] }, { x: [0], y: [0] }, {}]) {
    expect(
      parseWorks({ results: [{ ...work, abstract_inverted_index: index }] }, ["W789"]),
    ).toEqual([]);
  }
});

test("private or credential-bearing destinations cannot be used for PDF downloads", async () => {
  for (const url of [
    "https://127.0.0.1/file",
    "https://[::1]/file",
    "https://user@host.com/file",
    "http://example.org/pdf",
    "https://169.254.169.254/pdf",
  ]) {
    await expect(pdfAddress(url)).rejects.toThrow();
  }
});

test("reports only original sentences, not generated outcome numbers", () => {
  const original = "We measured latency. Accuracy reached 92.6% on the test set.";
  expect(outcomeExcerpt(original, "The system scored 92.6%.")).toBe(
    "Accuracy reached 92.6% on the test set.",
  );
  expect(outcomeExcerpt(original, "The system scored 99%.")).toBeNull();
  expect(outcomeExcerpt(original, null)).toBeNull();
});

test("independent measurements and their caveats remain traceable beyond two sentences", () => {
  const findings = [
    "Removal rose from 22.57% to 92.81%.",
    "Changing the dosage increased removal from 38.57% to 99.99%.",
    "Maximum adsorption capacity was 142.8 mg/g.",
    "Negative fitted parameters require further validation.",
  ];
  const excerpt = outcomeExcerpt(
    `We tested a material. ${findings.join(" ")}`,
    "Removal 22.57% to 92.81%; dosage 38.57% to 99.99%; capacity 142.8 mg/g. Negative fitted parameters require validation.",
  );
  expect(excerpt).toBe(findings.join(" […] "));
});

test("the findings matrix distinguishes an unverified setting from an unrequested method", () => {
  const evidence = "We studied traffic flow using public data.";
  const rating = classifyTopic(
    {
      focusRequirement: "Forecasting",
      focusCoverage: "Traffic analysis",
      focusScore: 0.5,
      focusEvidenceId: 1,
      objectRequirement: "Traffic flow",
      objectCoverage: "Traffic flow | public data",
      objectScore: 1,
      objectEvidenceId: 1,
      methodRequirement: null,
      methodCoverage: null,
      methodScore: null,
      methodEvidenceId: null,
      contextRequirement: "Urban roads",
      contextCoverage: null,
      contextScore: null,
      contextEvidenceId: null,
      reason: "Forecast accuracy is unavailable.",
      recommendation: "Verify the location.",
    },
    [evidence],
  );
  const rows = [
    {
      ...rating,
      paperId: 7,
      title: "Traffic",
      url: work.id,
      year: 2025,
      outcomeEvidence: null,
      supportingEvidence: "Data came from public sensors.",
    },
  ];
  const report = renderReport(
    "Urban traffic",
    "en",
    rows,
    calculateStatistics(rows),
    null,
    rating.recommendation,
  );
  expect(report).toContain(
    "| P7 | Traffic flow \\| public data | Not requested | Unverified: Urban roads | Forecast accuracy is unavailable. |",
  );
  expect(report).toContain("No verifiable outcome excerpt");
  expect(report).toContain("| method | — | — | — |");
  expect(report).toContain("Strong evidence on every requested aspect: 0/1");
  expect(report).toContain("> Data came from public sensors.");
});

const entry = {
  relevanceScore: 0.75,
  relevance: "relevant",
  focusScore: 1,
  objectScore: 0.5,
  methodScore: null,
  contextScore: null,
  focusStatus: "match",
  objectStatus: "match",
  methodStatus: "not_stated",
  contextStatus: "not_applicable",
};

test("statistics count papers once, exclude unknowns from median and distinguish missing from mismatch", () => {
  const stats = calculateStatistics([
    entry,
    {
      ...entry,
      relevanceScore: 0,
      relevance: "not_relevant",
      methodScore: 0,
      methodStatus: "mismatch",
    },
    { ...entry, relevanceScore: null, relevance: "insufficient_information" },
  ]);
  expect(stats).toMatchObject({
    totalPapers: 3,
    scoredPapers: 2,
    averageRelevance: 0.375,
    medianRelevance: 0.375,
    methodCoverage: 1 / 3,
    methodMatches: 0,
    contextCoverage: null,
  });
  expect(selectGap(stats)).toBe("method");
});

test("no score is not zero, and full alignment does not force a research gap", () => {
  const stats = calculateStatistics([
    { ...entry, relevanceScore: null, relevance: "insufficient_information" },
  ]);
  expect(stats.averageRelevance).toBeNull();
  expect(stats.medianRelevance).toBeNull();
  expect(
    selectGap(calculateStatistics([{ ...entry, objectScore: 1, methodStatus: "not_applicable" }])),
  ).toBeNull();
});
