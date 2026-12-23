import { topicAspects, topicScoring, type TopicAssessment } from "../domain/topic-scoring.ts";

export type LiteratureRow = TopicAssessment & {
  paperId: number;
  title: string;
  url: string;
  year: number | null;
  outcomeEvidence: string | null;
  supportingEvidence: string | null;
};

type Aspect = (typeof topicAspects)[number];
type NumericRow = Record<`${Aspect}Score` | "relevanceScore", number | null> &
  Record<`${Aspect}Status` | "relevance", string>;

export function calculateStatistics(rows: readonly NumericRow[]): Statistics {
  const scores = rows
    .flatMap((row) => (row.relevanceScore === null ? [] : [row.relevanceScore]))
    .sort((a, b) => a - b);
  const n = scores.length;
  function aspectStats(aspect: Aspect) {
    const requested = rows.filter((row) => row[`${aspect}Status`] !== "not_applicable");
    const scored = requested.filter((row) => row[`${aspect}Score`] !== null);
    return {
      coverage: requested.length ? scored.length / requested.length : null,
      matches: scored.filter((row) => row[`${aspect}Score`]! >= 0.75).length,
    };
  }
  const focus = aspectStats("focus");
  const object = aspectStats("object");
  const method = aspectStats("method");
  const context = aspectStats("context");
  return {
    totalPapers: rows.length,
    scoredPapers: n,
    relevantCount: rows.filter((row) => row.relevance === "relevant").length,
    partiallyRelevantCount: rows.filter((row) => row.relevance === "partially_relevant").length,
    notRelevantCount: rows.filter((row) => row.relevance === "not_relevant").length,
    insufficientInformationCount: rows.length - n,
    averageRelevance: n ? scores.reduce((a, b) => a + b, 0) / n : null,
    medianRelevance: n ? (scores[Math.floor((n - 1) / 2)]! + scores[Math.floor(n / 2)]!) / 2 : null,
    focusCoverage: focus.coverage,
    focusMatches: focus.matches,
    objectCoverage: object.coverage,
    objectMatches: object.matches,
    methodCoverage: method.coverage,
    methodMatches: method.matches,
    contextCoverage: context.coverage,
    contextMatches: context.matches,
  };
}

export type Statistics = Record<`${Aspect}Coverage`, number | null> &
  Record<`${Aspect}Matches`, number> & {
    totalPapers: number;
    scoredPapers: number;
    relevantCount: number;
    partiallyRelevantCount: number;
    notRelevantCount: number;
    insufficientInformationCount: number;
    averageRelevance: number | null;
    medianRelevance: number | null;
  };

export function selectGap(stats: Statistics) {
  let selected: Aspect | null = null;
  let lowest = Infinity;
  for (const aspect of topicAspects) {
    const coverage = stats[`${aspect}Coverage`];

    if (coverage !== null && stats[`${aspect}Matches`] === 0 && coverage < lowest) {
      selected = aspect;
      lowest = coverage;
    }
  }
  return selected;
}

export type Gap = {
  aspect: Aspect;
  title: string;
  description: string;
  recommendation: string;
};

function safe(text: string | null) {
  return text?.replace(/\s+/g, " ").replace(/[\\`*_[\]|<>#~]/g, "\\$&") ?? "—";
}

const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 2 });
function rate(score: number | null) {
  return score === null ? "—" : percent.format(score);
}

function scoreBreakdown(row: LiteratureRow, id: boolean) {
  let points = 0;
  let weight = 0;
  const missing: string[] = [];
  const excluded: string[] = [];
  for (const aspect of topicAspects) {
    const score = row[`${aspect}Score`];

    if (score !== null) {
      points += score * topicScoring.weights[aspect];
      weight += topicScoring.weights[aspect];
    } else if (row[`${aspect}Status`] === "not_stated") {
      missing.push(aspect);
    } else excluded.push(aspect);
  }
  const insufficient = id ? "Bukti tidak cukup untuk skor." : "Not scored: insufficient evidence.";
  const parts = [
    row.relevanceScore === null
      ? insufficient
      : `${points} / ${weight} = ${rate(row.relevanceScore)}.`,
  ];

  if (missing.length)
    parts.push(`${id ? "Belum terverifikasi" : "Unverified"}: ${missing.join(", ")}.`);

  if (excluded.length)
    parts.push(`${id ? "Tidak diminta" : "Not requested"}: ${excluded.join(", ")}.`);

  return parts.join(" ");
}

export function renderReport(
  title: string,
  language: "id" | "en",
  rows: readonly LiteratureRow[],
  stats: Statistics,
  gap: Gap | null,
  recommendation: string,
) {
  const id = language === "id";
  const ranked = rows.toSorted(
    (a, b) => (b.relevanceScore ?? -1) - (a.relevanceScore ?? -1) || a.paperId - b.paperId,
  );
  const studyFields = ["object", "method", "context"] as const;
  const strong = ranked.filter(
    (row) =>
      row.relevance === "relevant" &&
      topicAspects.every(
        (aspect) =>
          row[`${aspect}Status`] === "not_applicable" ||
          (row[`${aspect}Score`] ?? 0) >= topicScoring.relevantThreshold,
      ),
  );
  const strongIds = strong.map((row) => `P${row.paperId}`).join(", ") || "—";
  const lines = [
    `# ${safe(title)}`,
    "",
    id
      ? "Analisis terbatas pada abstrak dalam koleksi ini. Hasil bukan bukti kebaruan atau kualitas studi."
      : "This analysis covers only the abstracts in this collection. It does not establish novelty or study quality.",
    "",
    id ? "## Statistik literatur" : "## Literature statistics",
    "",
    id
      ? `Bukti kuat pada setiap aspek yang diminta: ${strong.length}/${rows.length} (${strongIds}). Paper lain memerlukan verifikasi sebelum digunakan sebagai bukti langsung.`
      : `Strong evidence on every requested aspect: ${strong.length}/${rows.length} (${strongIds}). All other papers require verification before use as direct evidence.`,
    "",
    id
      ? "**Relevansi topik berdasarkan skor berbobot**"
      : "**Weighted topical relevance, not confirmed study matches**",
    "",
    id
      ? `Dianalisis: ${stats.totalPapers}. Relevan: ${stats.relevantCount}. Sebagian relevan: ${stats.partiallyRelevantCount}. Tidak relevan: ${stats.notRelevantCount}. Informasi kurang: ${stats.insufficientInformationCount}.`
      : `Analyzed: ${stats.totalPapers}. Relevant: ${stats.relevantCount}. Partially relevant: ${stats.partiallyRelevantCount}. Not relevant: ${stats.notRelevantCount}. Insufficient information: ${stats.insufficientInformationCount}.`,
    "",
    id
      ? `Skor kecocokan: ${stats.scoredPapers}. Rata-rata: ${rate(stats.averageRelevance)}. Median: ${rate(stats.medianRelevance)}. Ini bukan metrik performa eksperimen.`
      : `Alignment scores: ${stats.scoredPapers}. Mean: ${rate(stats.averageRelevance)}. Median: ${rate(stats.medianRelevance)}. These are not experimental performance metrics.`,
    "",
    id ? "## Perbandingan temuan" : "## Study findings",
    "",
    id
      ? "| Paper | Objek atau variabel | Metode | Konteks studi | Temuan dan batas bukti |"
      : "| Paper | Study object or target | Method | Study setting | Findings and limitations |",
    "|---|---|---|---|---|",
    ...ranked.map((row) => {
      const details = studyFields.map((aspect) => {
        const requirement = row[`${aspect}Requirement`];

        if (!requirement) return id ? "Tidak diminta" : "Not requested";

        return safe(
          row[`${aspect}Coverage`] ??
            `${id ? "Belum terverifikasi" : "Unverified"}: ${requirement}`,
        );
      });
      return `| P${row.paperId} | ${details.join(" | ")} | ${safe(row.reason)} |`;
    }),
    "",
    id
      ? "ID paper merujuk ke kutipan di bawah. Jangan membandingkan angka antarstudi tanpa memeriksa kesetaraan metrik, populasi, dan kondisi pengujian."
      : "Paper IDs refer to the excerpts below. Results across studies are not directly comparable without matching measures, samples and test conditions.",
    "",
    id ? "## Matriks literatur" : "## Literature matrix",
    "",
    id
      ? "| Paper | Fokus | Objek | Metode | Konteks | Bukti | Relevansi |"
      : "| Paper | Focus | Object | Method | Context | Evidence | Relevance |",
    "|---|---:|---:|---:|---:|---:|---|",
    ...ranked.map(
      (row) =>
        `| P${row.paperId} | ${topicAspects.map((aspect) => rate(row[`${aspect}Score`])).join(" | ")} | ${rate(row.evidenceCoverage)} | ${rate(row.relevanceScore)} · ${row.relevance.replaceAll("_", " ")} |`,
    ),
    "",
    id
      ? "Bobot fokus/objek/metode/konteks: 35/30/20/15. Skor = poin berbobot dibagi bobot yang bisa dinilai. Tanda — bukan nol. Minimal 60% dari bobot yang diminta dan bukti fokus atau objek. Relevansi ≥75% menunjukkan kecocokan topik, bukan bukti semua syarat terpenuhi atau hasil pengukuran performa."
      : "Focus/object/method/context weights: 35/30/20/15. Score = weighted points divided by assessed weight. A dash is unscored, not zero. At least 60% of requested weight and evidence on focus or object are required. Relevant (≥75%) means topical fit, not proof of every requirement. These statistics measure literature alignment, not experimental outcomes.",
    "",
    id
      ? "Cakupan bukti per aspek = jumlah abstrak dengan skor numerik (termasuk nol) dibagi seluruh abstrak yang diperiksa untuk aspek itu. Abstrak tanpa bukti tetap termasuk penyebut."
      : "Coverage counts abstracts with a numeric score (including zero) out of all abstracts screened for that aspect. Missing evidence stays in the denominator. An excluded aspect has no denominator.",
    "",
    id
      ? "| Aspek | Dengan bukti / diperiksa | ID dengan bukti | Kecocokan ≥75% |"
      : "| Aspect | With evidence / screened | IDs with evidence | Matches ≥75% |",
    "|---|---:|---|---:|",
    ...topicAspects.map((aspect) => {
      const screened = rows.filter((row) => row[`${aspect}Status`] !== "not_applicable");

      if (!screened.length) return `| ${aspect} | — | — | — |`;

      const ids = screened.flatMap((row) =>
        row[`${aspect}Score`] === null ? [] : [`P${row.paperId}`],
      );
      const coverage = `${ids.length}/${screened.length} (${rate(stats[`${aspect}Coverage`])})`;
      return `| ${aspect} | ${coverage} | ${ids.join(", ") || "—"} | ${stats[`${aspect}Matches`]} |`;
    }),
    "",
    id ? "## Kandidat celah penelitian" : "## Candidate research gap",
    "",
  ];

  if (gap) lines.push(`### ${safe(gap.title)}`, "", safe(gap.description), "");
  else
    lines.push(
      id
        ? "Setiap aspek yang dinilai memiliki setidaknya satu kecocokan kuat. Ini tidak berarti semua aspek terpenuhi sekaligus dalam satu paper. Saran berikut adalah uji lanjutan, bukan klaim kebaruan."
        : "Each applicable aspect has at least one strong match. This does not imply that one paper addresses all aspects together. The proposed follow-up tests robustness rather than asserting a new gap.",
      "",
    );

  const rubric = ranked[0];
  lines.push(
    id ? "**Langkah berikutnya**" : "**Next step**",
    "",
    safe(recommendation),
    "",
    id ? "## Bukti dan sumber" : "## Evidence and sources",
    id
      ? "Nilai pengukuran yang tidak dilaporkan dalam abstrak tidak diketahui. Persentase kecocokan judul bukan hasil studi."
      : "Measured outcomes not stated in the abstract are unknown. Title-alignment percentages are not study results.",
    "",
    id
      ? "Kriteria yang sama digunakan untuk semua paper. Kutipan di bawah mendukung penilaian topik, bukan perbandingan hasil eksperimen antarstudi."
      : "The same title criteria apply to every paper. The excerpts document topic alignment, not a comparison of experimental results across studies.",
    "",
  );

  if (rubric) {
    for (const aspect of topicAspects) {
      const requirement = rubric[`${aspect}Requirement`];

      if (requirement) lines.push(`- **${aspect}**: ${safe(requirement)}`);
    }
    lines.push("");
  }

  const unavailable = id
    ? "Tidak ada kutipan hasil yang dapat diverifikasi dari abstrak."
    : "No verifiable outcome excerpt available in this abstract.";
  for (const row of ranked) {
    lines.push(
      `### P${row.paperId} · ${safe(row.title)} (${row.year ?? "—"})`,
      "",
      `<${row.url}>`,
      "",
      scoreBreakdown(row, id),
      "",
      id ? "**Hasil studi dari abstrak**" : "**Study outcomes from the abstract**",
      "",
      row.outcomeEvidence ? `> ${safe(row.outcomeEvidence)}` : unavailable,
      "",
    );

    if (row.supportingEvidence) {
      lines.push(
        id ? "**Kutipan pendukung**" : "**Supporting excerpts**",
        "",
        `> ${safe(row.supportingEvidence)}`,
        "",
      );
    }

    const seen = new Set<number>();
    for (const aspect of topicAspects) {
      const sentence = row[`${aspect}EvidenceId`];

      if (sentence === null || seen.has(sentence)) continue;

      seen.add(sentence);
      const aspects = topicAspects.filter((key) => row[`${key}EvidenceId`] === sentence);
      const assessments = aspects.map((key) => `${key}: ${safe(row[`${key}Coverage`])}`);
      lines.push(assessments.join(" · "), "");
      lines.push(
        `> P${row.paperId} · S${sentence} (${aspects.join(", ")}): ${safe(row[`${aspect}Evidence`])}`,
        "",
      );
    }
  }
  return lines.join("\n");
}
