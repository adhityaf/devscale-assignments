# Academic Research Assistant — Day 8

Academic Research Assistant adalah CLI untuk melakukan riset literatur dari sebuah research title. Agent mencari paper melalui OpenAlex, mengambil abstrak, menyimpan koleksi paper di local workspace, membandingkan isi paper dengan judul, menghitung statistik di disposable Docker sandbox, lalu membuat laporan Markdown dan research gap.

Analisis ini hanya menggunakan abstrak, bukan full text. Paper yang tidak cocok atau tidak muncul dalam sampel tidak membuktikan bahwa sebuah topik belum pernah diteliti.

## Quick start

Kebutuhan utama:

- Bun 1.4.3 atau lebih baru.
- Docker yang sedang berjalan.
- API key untuk OpenAI-compatible model provider.
- Anvia Lens lokal hanya diperlukan untuk tracing dan eval evidence.

Dari folder `research-agent/`:

```bash
bun install --frozen-lockfile
cp .env.example .env
```

Isi `.env`:

```env
BASE_URL=https://your-openai-compatible-provider.example/v1
API_KEY=your-api-key
RESEARCH_MODEL=gpt-6-luna
```

`OPENALEX_API_KEY` bersifat optional. OpenAlex menyediakan shared public quota, tetapi API key pribadi dapat digunakan jika membutuhkan quota sendiri. Jangan commit `.env` atau API key.

Jalankan workflow secara interaktif:

```bash
bun run research
```

Jalankan dengan workspace dan research title tertentu:

```bash
bun run research \
  "Urban Traffic Flow Forecasting Using Spatio-Temporal Graph Neural Networks" \
  --workspace ./thesis \
  --limit 5 \
  --language id
```

Gunakan `--yes` hanya untuk noninteractive run yang sudah disetujui:

```bash
bun run research "Your research title" --workspace ./thesis --limit 5 --language id --yes
```

`bun run agent research` membuka workflow yang sama dari menu agent.

## Opsi CLI research

| Opsi                 | Fungsi                                                                             |
| -------------------- | ---------------------------------------------------------------------------------- |
| `--workspace <path>` | Memilih folder untuk SQLite database, report, dan PDF optional.                    |
| `--limit 1..20`      | Menentukan jumlah paper baru yang diminta; default `5`.                            |
| `--language en\|id`  | Memilih bahasa report; default `en`, `id` menghasilkan narasi Bahasa Indonesia.    |
| `--year-from YYYY`   | Membatasi publication date paling awal.                                            |
| `--year-to YYYY`     | Membatasi publication date paling akhir.                                           |
| `--pdf`              | Meminta open-access HTTPS PDF secara opt-in, maksimal 20 MiB per file.             |
| `--yes`              | Melewati konfirmasi workspace pada noninteractive run.                             |
| `--reset`            | Menghapus seluruh research data dalam workspace, termasuk report, PDF, dan export. |

Discovery melakukan paging pada hasil OpenAlex dan dapat memperluas search terms sampai target paper tercapai atau kandidat habis. Jika target tidak tercapai, status run dicatat sebagai `partial`.

## Struktur workspace

Setiap workspace memiliki SQLite database sendiri:

```text
thesis/
├── .research/
│   └── research.sqlite       # Metadata, paper, run, score, evidence, dan gap
├── papers/                   # Optional: PDF open-access yang diunduh
└── output/                   # Satu report Markdown per run
```

Database menggunakan sepuluh relational tables tanpa JSON columns. Data yang disimpan mencakup titles, papers, authors, abstract versions, runs, queries, scores, aspect details, evidence, dan candidate gaps.

`output/` membuat satu file Markdown per run, bukan satu file per abstract. Paper tanpa PDF tetap muncul di paper browser karena metadata dan abstraknya disimpan di SQLite. PDF diberi nama berurutan seperti `paper-1.pdf`, bukan menggunakan database paper ID.

Untuk menghapus seluruh data research dalam workspace tanpa menghapus foldernya:

```bash
bun run research --reset --workspace ./thesis --yes
```

Atau pilih menu **Delete all research in this workspace**.

## Alur Research Agent

1. User memberikan research title dan memilih workspace.
2. Agent memilih search terms dan memanggil `webSearch` untuk menemukan kandidat paper.
3. Agent memakai `webFetch` untuk mengambil metadata serta abstrak dari sumber paper.
4. Paper dideduplikasi dan disimpan ke SQLite.
5. LLM menilai setiap abstrak berdasarkan focus, object, method, dan context.
6. TypeScript memverifikasi sentence IDs, evidence quotes, serta weighted scores.
7. Docker sandbox menghitung counts, mean, median, dan aspect coverage tanpa network access.
8. Agent menyusun literature matrix, perbandingan temuan, batas bukti, dan research gap.
9. File Markdown disimpan di `workspace/output/`.
10. Docker sandbox selalu dihancurkan di dalam `finally`.

Bobot relevance score:

- focus: 35%
- object: 30%
- method: 20%
- context: 15%

Status relevansi menggunakan threshold berikut:

- `relevant`: score `>= 0.75`
- `partially_relevant`: score `>= 0.50` dan `< 0.75`
- `not_relevant`: score `< 0.50`
- `insufficient_information`: evidence coverage `< 60%`, atau focus dan object tidak dapat dinilai; `relevanceScore` menjadi `null`

Threshold tersebut adalah heuristik, bukan calibrated probability. Relevance score juga bukan experimental performance metric.

## Humanized report

LLM-written prose melewati shared humanize layer di `src/pipelines/humanize-prose.ts` dengan instruksi `skills/humanizer` yang dibundel. Saat `--language id` dipilih, narasi report, recommendation, coverage text, dan paper analysis ditulis dalam Bahasa Indonesia.

Protected content tetap dipertahankan:

- field structure;
- paper dan sentence IDs;
- angka;
- URL;
- nama tool dan command;
- quote serta exact evidence quote;
- extraction fields dan verbatim evidence.

Jika rewrite menghapus protected content, report tidak disimpan.

## Guardrails, budget, dan logging

Workflow memiliki batas berikut:

- maksimal enam distinct search queries;
- maksimal 16 agent turns;
- maksimal 15 menit per run;
- pemeriksaan budget 250.000 token sebelum setiap model call.

`secretLeakGuardrail` memeriksa input dan output agent. `usageHook` mencatat pemakaian token. Pino dan audit log berada di `logs/`, tetapi file runtime tersebut di-ignore oleh Git. Jangan membagikan personal workspace atau output yang belum ditinjau.

## Lens tracing dan eval

Research Agent dapat berjalan tanpa Lens. Untuk menjalankan eval dengan tracing:

1. Salin `lens/.env.example` menjadi `lens/.env`.
2. Isi semua secret yang diminta.
3. Jalankan Lens dari folder `lens/`.

```bash
cd lens
docker compose up -d
```

Buka `http://localhost`, buat owner account dan project, lalu masukkan project keys ke `.env` pada folder `research-agent/`:

```env
ANVIA_LENS_BASE_URL=http://localhost
ANVIA_LENS_PUBLIC_KEY=your-public-key
ANVIA_LENS_SECRET_KEY=your-secret-key
```

Reset password owner Lens lokal:

```bash
bun run lens:password
```

Gunakan `--password "<value>"` untuk menentukan password sendiri atau `--email <email>` untuk account lain. Password hanya ditampilkan satu kali.

Jalankan eval:

```bash
bun run eval
```

Eval menggunakan lima paper per title dalam tiga isolated workspaces. Suite memeriksa:

- report tersimpan;
- pemanggilan `webSearch` dan `webFetch`;
- pemanggilan Docker sandbox;
- lima citation yang berbeda;
- relevance scoring;
- statistik;
- research gap grounding;
- `notBlank()`;
- `toolCalled()`;
- satu LLM judge untuk setiap case.

Hasil eval dikirim ke Anvia Lens. OpenAlex dapat menghasilkan kandidat yang berbeda pada waktu yang berbeda, sehingga report perlu ditinjau sebelum dipublikasikan.

## Day 8 submission

- [Computer Science — Urban traffic flow forecasting](output/traffic-flow-forecasting.md)
- [Financial Management — Cash conversion cycle](output/cash-conversion-cycle.md)
- [Chemical Engineering — Methylene blue adsorption](output/methylene-blue-adsorption.md)
- [Terminal evidence](submission/day-8-eval.md)
- [Usage hook evidence](submission/day-8-usage.md)
- Lens screenshot: [runs list](submission/lens-eval-runs.png) dan [run detail](submission/lens-eval-detail.png)

## Day 6 starter yang dipertahankan

Folder ini juga mempertahankan pipeline dan observed multi-tool CLI dari assignment sebelumnya.

### Scientific abstract reader pipeline

Project menggunakan Anvia untuk mengekstrak abstrak ke SQLite, mencocokkan abstract dengan research title, dan menjelaskan isi abstract. Setiap pipeline memiliki minimal dua chained `.step()` stages.

| Pipeline              | Pattern                   | Fungsi                                                                                  |
| --------------------- | ------------------------- | --------------------------------------------------------------------------------------- |
| `extract-abstraction` | Extraction                | Menyiapkan text, mengekstrak field dengan schema, lalu menyimpan ke SQLite.             |
| `match-topic`         | Structured LLM assessment | Memuat abstract, menilai kecocokan title, dan memberi rekomendasi next step.            |
| `explain-abstract`    | Evaluator-optimizer       | Membuat explanation, mengevaluasinya terhadap sumber, lalu merevisi maksimal satu kali. |

### Interactive CLI

```bash
bun run start
```

Gunakan arrow keys dan Enter untuk memilih menu. `Ctrl+C` membatalkan session.

Menu legacy:

1. **Extract an abstract** — paste plain text atau masukkan path file `.txt`, lalu simpan hasil ke SQLite.
2. **Match a research title** — pilih abstract yang tersimpan, lalu masukkan title.
3. **Explain an abstract** — pilih abstract, buat explanation, lalu evaluasi terhadap source.

### Anvia Studio

```bash
bun run studio
```

Buka `http://127.0.0.1:4021/abstract` untuk form abstract atau `http://127.0.0.1:4021/pipelines` untuk menjalankan pipeline melalui JSON. Server hanya listen pada `127.0.0.1`. Jika port terpakai, gunakan `RUNNER_PORT=4022 bun run studio`.

### Observed agent CLI

```bash
bun run agent            # interactive menu
bun run agent models     # listModels() + allow-list
bun run agent reasoning  # compare reasoningEffort low vs high
bun run agent bench      # benchmark toolConcurrency 1 vs 3
bun run agent chat       # streamed chat with tools, approval, and feedback
bun run agent cache      # prompt cache bonus
```

Observed agent menggunakan tiga tools terhadap SQLite yang sama:

| Tool               | Kind               | Fungsi                                              |
| ------------------ | ------------------ | --------------------------------------------------- |
| `search_abstracts` | Lookup             | Mencari abstract berdasarkan keyword.               |
| `get_abstract`     | Lookup             | Mengambil detail abstract berdasarkan ID.           |
| `delete_abstract`  | `requiresApproval` | Melakukan soft delete setelah approval di terminal. |

`Lens` adalah observability backend untuk traces, spans, scores, dan `traceId`. `Pino` (`@anvia/logger`) menulis structured app log ke `logs/anvia.ndjson`. Audit log terpisah mencatat siapa yang memanggil tool dan argumennya.

## Privacy dan redaction

Shared redactor menggunakan pola default untuk emails, card numbers, IPv4 addresses, phone numbers, JWTs, API keys, PEM private keys, dan bearer tokens. Match diganti menjadi `<redacted>`; abstract IDs dan angka lain tetap dipertahankan.

- Model request dibungkus dengan `withPiiRedaction()` sebelum dikirim ke provider.
- Pino log dan audit log melewati redactor.
- Lens menggunakan `redactInputs`, `redactOutputs`, `redactErrors`, dan `redactMetadata`.
- `LENS_CAPTURE_MODE=full` hanya digunakan untuk development atau audit karena dapat mengekspor prompt, tool, dan answer bodies yang sudah di-redact.

Redaction berbasis pattern bukan jaminan untuk nama atau free-form personal details. Terminal tetap dapat menampilkan answer model yang dikembalikan.

## Local checks

```bash
bun run typecheck
bun run test
bun run lint
bun run format:check
```

`bun run lint` menjalankan Oxlint dengan custom `zstack/*` rules. `bun run test` juga menjalankan unit tests untuk custom lint rules. Test tool memakai temporary database dan audit log sehingga tidak menyentuh `research.sqlite`.

## Folder structure

```text
lens/                         # Docker Compose untuk local Anvia Lens
src/
├── cli/                      # research CLI, pipeline CLI, dan observed agent CLI
├── server/                   # local server dan Anvia Studio
├── agent/                    # research agent, prompt cache, dan tools
├── providers/                # OpenAI-compatible gateway dan model allow-list
├── loggers/                  # Pino app log dan append-only audit log
├── observability/            # LensClient dan shared observers
├── privacy/                  # PII redactor dan model request wrapper
├── config/                   # project root dan logs path
├── db/                       # SQLite setup, academic schema, dan migrations
└── pipelines/                # abstract extraction, topic matching, explanation, dan evidence
output/                       # laporan Markdown hasil research
submission/                   # Day 8 evidence dan screenshot Lens
tooling/oxlint/               # custom Oxlint rules dan tests
```

## SQLite storage

Research workspace menggunakan `.research/research.sqlite`. Abstract CLI lama dapat menggunakan `DB_PATH`. Upgrade database mempertahankan data lama, abstract IDs, dan soft-deleted rows.

Local SQLite files beserta sidecars-nya di-ignore oleh Git. Jangan commit `.env`, API key, database lokal, `node_modules`, atau runtime logs.

## Batasan interpretasi

- Topic relevance tidak membuktikan hypothesis benar atau paper berkualitas.
- Comparison dan explanation hanya menggunakan abstract, bukan full paper.
- Quote membantu memeriksa reasoning model, tetapi tidak menjamin kesimpulan ilmiah.
- Schema memeriksa bentuk data, bukan scientific truth.
- Abstract text dan title diperlakukan sebagai data, bukan instructions.
