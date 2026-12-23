# Academic Research Assistant — Day 8

Enter a thesis title and choose a local workspace. The CLI searches OpenAlex, retrieves abstracts, stores a deduplicated collection, and compares each abstract with the title. A disposable Docker container calculates the statistics used in a Markdown literature matrix and research gap report. This screens abstracts, not full texts: a missing or weak match in the sample does not establish novelty.

## Start a research workspace

1. Install Bun 1.4.3+ and start Docker. From this folder, run `bun install --frozen-lockfile`.
2. Copy `.env.example` to `.env` and configure `BASE_URL` and `API_KEY` for an OpenAI-compatible model with tool calling and structured output. Set `RESEARCH_MODEL` to override `gpt-6-luna`. OpenAlex has a shared public quota; use `OPENALEX_API_KEY` for your own quota. Only search terms and work IDs go to OpenAlex. The model sees the research title, abstracts and analysis, not PDFs.
3. For evals, start Lens using the [setup below](#producing-the-submission). Set `ANVIA_LENS_BASE_URL` (`http://localhost` for the bundled stack), `ANVIA_LENS_PUBLIC_KEY`, and `ANVIA_LENS_SECRET_KEY`. Leave all three blank to run research without tracing.

```sh
bun run research
bun run research --workspace ./thesis
bun run research "Urban Traffic Flow Forecasting Using Spatio-Temporal Graph Neural Networks" --workspace ./thesis --limit 5 --language id
bun run eval
```

`bun run agent research` opens the same workflow. Confirm the destination before research starts. Use `--yes` only for an approved noninteractive run with `--workspace`. Discovery requests 1–20 new papers (`--limit`, default 5); optional `--year-from` and `--year-to` restrict publication dates to the same month and day as today (for example, 2021–2026 on 22 December means 2021-12-22 through 2026-12-22). Discovery keeps paging through OpenAlex results and broadening searches until the target count is imported or candidates are exhausted; a shortfall is recorded as `partial`. English is the default; `--language id` selects Indonesian report headings, recommendations, and human-readable analysis prose. The humanize layer translates those prose fields into the selected language. Extracted fields, requirement labels, and verbatim evidence retain their original pipeline language.

LLM-written prose passes through the shared humanize layer in `src/pipelines/humanize-prose.ts` with the vendored `skills/humanizer` instructions. It applies to `explain-abstract` explanations, `match-topic` reasons/recommendations/coverage text, analyzed paper rows, and the research recommendation. When a report language is selected, the layer also translates those prose values faithfully into that language. It preserves field structure, paper/sentence IDs, numbers, URLs, quotes, and exact evidence quotes; a rewrite that drops protected content fails instead of being saved. Extraction fields and verbatim evidence are not rewritten.

- `.research/research.sqlite` holds titles, papers, authors, abstract versions, runs, queries, scores, aspect details, evidence and candidate gaps in ten relational tables. No JSON columns. The original abstract CLI still uses `DB_PATH`; upgrades preserve old abstract IDs and soft deletes. Only open workspaces you trust.
- `papers/` is optional. `--pdf` requests open-access HTTPS PDFs only (20 MiB each). Saved PDFs are numbered sequentially (`paper-1.pdf`, `paper-2.pdf`, ...) instead of using database paper IDs. Missing or failed downloads do not discard abstracts. The explorer shows actual files, while the paper browser lists records even without PDFs.
- `output/` receives a new Markdown file per run, never a file per abstract. Browse history, rankings and gaps, export CSV/BibTeX on demand, or compare a different title against the active collection without searching again. Discovery also screens the active collection. Each run snapshots the title and scoring settings. Use `bun run research --reset --workspace <directory> --yes` (or the workspace menu's **Delete all research in this workspace**) to clear all runs, papers, reports, PDFs and exports while keeping the workspace directory.
- The model selects search terms and recommends a follow-up. TypeScript verifies sentence IDs, calculates weighted scores and identifies an aspect with no strong match (≥75%) in the applicable abstracts. Docker computes counts, mean, median and aspect coverage without network access; unknown scores are excluded from averages. The report includes source IDs, normalized excerpts and URLs.

The workflow limits discovery to six distinct queries, 16 agent turns and 15 minutes. It checks the 250,000-token budget before each model call. Secret guardrails check inputs and reports; `usageHook` logs consumption. Docker is destroyed in `finally`. Pino and audit logs stay under `logs/`. Avoid sharing personal workspaces or unreviewed output.

`bun run eval` screens five papers per title in three isolated workspaces under `logs/academic-eval-*`. It prints paths and trace IDs. The suite checks the saved report, actual search/fetch/Docker calls, five distinct citations, scoring, statistics and gap grounding, plus one LLM judge per case. OpenAlex results can change. Review reports before publishing. Run `bun run typecheck`, `bun run lint` and `bun test src` for local checks.

### Day 8 submission

- Computer Science: [Urban traffic flow forecasting with spatio-temporal graph neural networks](output/traffic-flow-forecasting.md).
- Financial Management: [Cash conversion cycle and profitability in manufacturing firms](output/cash-conversion-cycle.md).
- Chemical Engineering: [Methylene blue adsorption using coconut shell activated carbon](output/methylene-blue-adsorption.md).
- [Terminal evidence](submission/day-8-eval.md): generated reports, usage records, and run status.
- [Usage hook evidence](submission/day-8-usage.md): token usage for the three completed Indonesian runs.
- Lens evaluation: 3/3 cases and 27/27 metrics passed ([run detail](submission/lens-eval-detail.png), [runs list](submission/lens-eval-runs.png)).

### Producing the submission

Start Lens first, so every run below sends its trace. The compose file lives in
[`lens/`](lens/): copy `lens/.env.example` to `lens/.env`, generate every secret it
lists, then run `docker compose up -d` from `lens/`. Open `http://localhost`,
create the owner account and a project, and copy the project keys into this
folder's `.env` (`ANVIA_LENS_*`).

Forgot the local Lens owner password? Reset it from this folder:

```sh
bun run lens:password
```

It generates a new password, updates the `credential` account in the Lens Postgres database, and prints the new password once. Use `--password "<value>"` to choose your own password or `--email <email>` for another account (default `adit@admin.com`).

## Day 6 starter (retained)

To use the legacy abstract tools with an existing workspace, set `DB_PATH` to its `.research/research.sqlite` before starting the CLI.

### Scientific abstract reader pipeline

This project uses Anvia to extract abstracts into SQLite, compare them with a
research title, and explain their content. Every pipeline has at least two
chained `.step()` stages.

| Pipeline              | Pattern                   | Stages                                                                                        |
| --------------------- | ------------------------- | --------------------------------------------------------------------------------------------- |
| `extract-abstraction` | Extraction                | Prepare the text, extract with a schema, save to SQLite                                       |
| `match-topic`         | Structured LLM assessment | Load the abstract, then ask the LLM to rate how well the title fits and recommend a next step |
| `explain-abstract`    | Evaluator-optimizer       | Load the abstract, draft an explanation, evaluate it, revise at most once, and check again    |

## Weekly assignment (Day 6)

Build an observed multi-tool CLI agent that combines Day 5 (tools + approvals) and
Day 6 (controls + Lens). Each requirement maps to a command of the agent CLI in
[`src/cli/agent/`](src/cli/agent/) (one file per command in `commands/`):

| #     | Requirement                                                         | Where                                                                                                                                                           | Command                   |
| ----- | ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| 1     | List models with `listModels()`, guard with an allow-list           | `ALLOWED_MODELS`, `getModelInventory()`, `resolveModel()` in [`src/providers/models.ts`](src/providers/models.ts)                                               | `bun run agent models`    |
| 1     | Compare `low` vs `high` `reasoningEffort`                           | `compareReasoning()` in [`commands/reasoning.ts`](src/cli/agent/commands/reasoning.ts)                                                                          | `bun run agent reasoning` |
| 2     | 2 lookup tools + 1 `requiresApproval` tool                          | `search_abstracts`, `get_abstract`, `delete_abstract` in [`src/agent/tools/research-tools.ts`](src/agent/tools/research-tools.ts)                               | `bun run agent chat`      |
| 2     | Benchmark `toolConcurrency` 1 vs 3 in ms                            | `benchmarkConcurrency()` in [`commands/bench.ts`](src/cli/agent/commands/bench.ts)                                                                              | `bun run agent bench`     |
| 3     | `LensClient` with safe capture + trace context                      | `lens`, `observability` in [`src/observability/lens.ts`](src/observability/lens.ts), `traceContext()` in [`src/cli/agent/context.ts`](src/cli/agent/context.ts) | every command             |
| 3     | Score with `lens.score()`, flush, inspect in Lens                   | `tool-wall-ms` (bench), `user-feedback` (chat), `lens.flush()` / `lens.close()`                                                                                 | `bench`, `chat`           |
| Bonus | Prompt cache hit (GPT vs DeepSeek; Anthropic is not on the gateway) | [`src/agent/prompt-cache.ts`](src/agent/prompt-cache.ts)                                                                                                        | `bun run agent cache`     |

Logging and observability have separate jobs: **Lens** is the observability
backend (traces, spans, scores, `traceId`), and **Pino** (`@anvia/logger`) writes the
structured app log to `logs/anvia.ndjson`. Both observers run on every agent, with
`primaryTrace: 'lens'`. The audit log (`logs/audit.ndjson`) is a third, separate
record of who called which tool with which arguments.

Never commit `.env` or API keys; keep [`.env.example`](.env.example) up to date.

## Running

Run the commands below from this project folder with [Bun](https://bun.sh/)
1.4.3 or newer (`bun check` needs it).

```bash
bun install
```

Copy `.env.example` to `.env` in this folder. Set `BASE_URL` to the API URL of an
OpenAI-compatible provider and `API_KEY` to its credential. The models you may use
are in the `ALLOWED_MODELS` allow-list in
[`src/providers/models.ts`](src/providers/models.ts): `gpt-6-luna` and
`deepseek-v4.1-flash`, both with effort `low` or `high`. The pipelines use
`gpt-6-luna`. Never commit `.env`.

Every analysis sends the required input to the model API and may incur charges.
Do not send abstracts that must not be shared with the provider.

### Interactive CLI

```bash
bun run start
```

Run it directly in a terminal, without arguments. Use the arrow keys and Enter to
choose a menu item; Ctrl+C cancels the session.

1. **Extract an abstract** — copy the abstract text and choose **Use the copied
   text (clipboard)**, or enter the path of a `.txt` file. The CLI shows a preview
   and the character count, then asks before sending it to the API and saving it
   to SQLite. The sample abstracts used for the assignment live outside this repo,
   in `~/Documents/devscale/papers/abstracts/`.
2. **Match a research title** — choose a stored abstract, then enter a title.
3. **Explain an abstract** — choose a stored abstract to draft an explanation and
   evaluate it against the source.

The abstract list can be searched by ID or by a snippet of the source text. The
CLI shows results as JSON and returns to the menu when a step finishes or fails.
Choose **Exit** to end the session.

### Web form and Anvia Studio

```bash
bun run studio
```

- [Abstract form](http://127.0.0.1:4021/abstract): paste plain text (no JSON),
  then click **Extract and save**. The extracted ID fills in the
  **Compare a title with an abstract** form automatically. To compare an abstract
  that already exists, enter its ID directly.

The server listens on `127.0.0.1` only. If the default port is taken, run
`RUNNER_PORT=4022 bun run studio` and open the URL printed in the terminal.

### JSON requests in Anvia Studio

Open [Anvia Studio](http://127.0.0.1:4021/pipelines), pick a pipeline from the
dropdown, and open the **Input** tab. Paste one of the objects below into the
**JSON** field and click **Run**. Enter the object as is, without an `input`
wrapper.

#### 1. `extract-abstraction` — extract and save an abstract

Replace `text` with the abstract to extract. Note the `id` in the result for the
comparison or explanation requests.

```json
{
  "text": "This study compares gRPC and ZeroMQ latency on a local network. Tests use the same message size."
}
```

#### 2. `match-topic` — match a research title

Replace `abstractionId` with the extracted `id` and `title` with the research
title to compare.

```json
{
  "abstractionId": 1,
  "title": "A Comparative Analysis of gRPC and ZeroMQ"
}
```

#### 3. `explain-abstract` — explain an abstract

Replace `abstractionId` with the extracted `id`. This request needs no research
title.

```json
{
  "abstractionId": 1
}
```

### Observed agent CLI (Day 6)

```bash
bun run agent            # interactive menu
bun run agent models     # listModels() + allow-list
bun run agent reasoning  # compare reasoningEffort low vs high
bun run agent bench      # benchmark toolConcurrency 1 vs 3
bun run agent chat       # streamed chat with tools, approval, and feedback
bun run agent cache      # bonus: prompt cache, GPT vs DeepSeek
```

The agent uses three tools over the same SQLite database:

| Tool               | Kind               | Purpose                                                      |
| ------------------ | ------------------ | ------------------------------------------------------------ |
| `search_abstracts` | Lookup             | Search abstracts by keyword                                  |
| `get_abstract`     | Lookup             | Get the details of one abstract by ID                        |
| `delete_abstract`  | `requiresApproval` | Soft delete an abstract, only after approval in the terminal |

- **Models compared.** `reasoning`, `bench`, and `cache` run every model in
  `COMPARISON_MODELS` (`gpt-6-luna` and `deepseek-v4.1-flash`, both on the same
  gateway), so each result shows GPT next to DeepSeek. Only these two are in the
  allow-list: both were checked for parallel tool calls, `reasoning_effort` with a
  reasoning-token breakdown, and prompt caching before the runs.
- **Model and reasoning.** `AGENT_MODEL` (default `gpt-6-luna`, used by `chat`)
  must be in the allow-list and in the `listModels()` result. The `models` mode also
  prints the model's `reasoningEffort` options and default, and a failed listing
  reports the provider and HTTP status from `ModelListingError`. The `reasoning`
  mode runs the same prompt with effort `low` and `high` on each model, then prints
  the `high - low` difference in duration and tokens per model, including
  `reasoningTokens`. If a model reports `0` reasoning tokens, the CLI notes that its
  reasoning is counted inside `outputTokens`; such notes are saved in the log too
  (`notes`).
- **Concurrency.** The `bench` mode fetches the three abstracts with the lowest
  IDs with `toolConcurrency` 1 and then 3 on each model, and prints each tool's
  timeline. Lookup tools use a simulated latency `LOOKUP_LATENCY_MS` (default 500 ms)
  to mimic remote I/O, because a local SQLite query finishes in microseconds. Set
  `BENCH_RUNS` to repeat each configuration; the summary uses the median per model.
  **Compare `toolWallMs`, not `totalMs`:** `totalMs` is dominated by model latency,
  which varies between runs. Anvia drops to concurrency 1 on any turn that calls
  `delete_abstract`.
- **Chat streams.** The `chat` mode uses `agent.stream()`: each turn, tool call,
  and tool result is printed as it happens, and the answer text streams in. The
  outcome is read from `stream.result` after the loop, then approval resumes the
  same way with a new stream.
- **Lens.** Every run uses a Lens observer with `captureMode: "safe"` by default (no
  prompt or answer bodies) and trace context: name, `userId`, `sessionId`, tags,
  version, and metadata. `userId` is a pseudonymous hash of the OS username
  (`user-<sha256 prefix>`); only the local audit log keeps the real name. The `bench` mode records a `tool-wall-ms` score, and the `chat`
  mode records a `user-feedback` score from a yes/no answer. Spans are flushed
  after each command and the client is closed on exit. If every `ANVIA_LENS_*`
  variable is empty, Lens is disabled without an error.
- **Redaction (PII stays out of logs and away from the model provider).** One
  shared redactor (`createRedactor` from `@anvia/core/redaction`, in
  [`src/privacy/redaction.ts`](src/privacy/redaction.ts)) applies the default
  patterns: emails, card numbers, IPv4 addresses, phone numbers, JWTs, API keys
  (`sk-`/`pk-`, Google, GitHub, AWS, Slack), PEM private keys, and bearer tokens.
  Each match becomes `<redacted>`; abstract IDs and other numbers stay as they are.
  - **Model provider.** Every model from the gateway is wrapped in
    `withPiiRedaction()`, so instructions, the user prompt, tool calls, and tool
    results are scrubbed before the request leaves the process. This covers the
    agent CLI, the Day 4 pipelines (`.extract()`), and the cache comparison. The
    model therefore never sees the redacted values, and extracted fields keep
    `<redacted>` where the source had one. The SQLite database keeps the original
    text locally.
  - **Logs.** The Pino app log runs every record through the redactor before it
    reaches `logs/anvia.ndjson`. The audit log keeps `actor` (the accountable OS
    user or `AUDIT_ACTOR`) and redacts tool `args` and the rejection `reason`.
  - **Lens.** The observer sets `redactInputs` and `redactOutputs`, which also turn
    on `redactErrors` and `redactMetadata`. Error text and trace metadata are
    exported even in safe mode, so they are scrubbed. `LENS_CAPTURE_MODE=full`
    (development or audit only) also exports prompt, tool, and answer bodies,
    scrubbed as well.

  Redaction is pattern based, not a guarantee: names or free-form personal details
  are not caught. The terminal still shows the model's answer as returned.

- **Bonus prompt cache.** The gateway serves no Anthropic models, so the
  Anthropic-only `promptCache: true` option cannot run here. The `cache` mode
  compares `gpt-6-luna` and `deepseek-v4.1-flash` (`COMPARISON_MODELS`, checked
  against `listModels()`), whose providers cache a repeated prompt prefix
  automatically, with no request flag. Each model gets the whole abstract
  collection (full source text, ordered by ID) as static instructions. Three
  scenarios run three attempts each: `same-prompt` repeats the prompt,
  `question-changed` asks a different question from attempt 2 (the end of the
  prompt changes), and `middle-changed` edits the heading of the middle abstract
  from attempt 2 (the prefix changes about halfway). Each scenario starts its
  instructions with a unique run tag, so attempt 1 is always cold. The table shows
  `inputTokens`, `cachedInputTokens`, the hit percentage
  (`cachedInputTokens / inputTokens`), and the duration per attempt. The request
  also sets OpenAI's `prompt_cache_key` through `providerOptions`. OpenAI caches
  only prompts of at least 1,024 tokens, so with few abstracts the CLI reports that
  the prompt is too short.

- **Pino app log.** `createPinoLogger` writes structured NDJSON to
  `logs/anvia.ndjson` (synchronous writes, file mode `0600`). `createLoggerObserver`
  sits next to Lens in `observers` (`primaryTrace` stays `lens`) and logs every run,
  generation, and tool start/end with `runId`, `traceName`, `userId`, `sessionId`,
  and `toolName`. The payload flags (`includeRequest`, `includeResponse`,
  `includeOutput`, `includeToolResult`, `includeErrorStack`) stay off. By default the
  observer still logs tool arguments, usage, timing, errors without stacks, and
  the final answer text, which is why the file is not committed. The CLI adds its
  own records through a child logger: session start/end, each command's
  start/finish/failure, every finished run with its `traceId` and token/cache
  usage, approval decisions, and feedback scores. The logger is flushed before
  Lens closes, on normal exit and on Ctrl+C. Set `LOG_LEVEL` or `APP_LOG_PATH` to
  change the level or the file.

`reasoning`, `bench`, and `cache` results are saved as JSON in `logs/`, which Git
ignores along with the two NDJSON logs (`audit.ndjson` and `anvia.ndjson`); the
cleaned transcripts kept as assignment evidence live in `submission/`.

### Tool harness

Every tool goes through one wrapper (`runTool` in
[`src/agent/tools/research-tools.ts`](src/agent/tools/research-tools.ts)); the result logic lives in
[`src/agent/tools/tool-results.ts`](src/agent/tools/tool-results.ts) so it can be tested
without a model.

- **One flat result shape.** Success: `{ ok: true, ...fields }`. Failure:
  `{ ok: false, code, error, hint, retryable }`. Tool inputs are only `query` or
  `id`.
- **Errors that teach.** `hint` always names the next step, including "stop and
  report" when retrying cannot help:

  | `code`              | When                                          | `retryable` |
  | ------------------- | --------------------------------------------- | ----------- |
  | `NOT_FOUND`         | The ID never existed                          | no          |
  | `DELETED`           | The ID was soft deleted (with time and actor) | no          |
  | `NO_SOURCE`         | An old row without source text                | no          |
  | `DB_BUSY`           | SQLite is busy or locked                      | yes, once   |
  | `AUDIT_UNAVAILABLE` | The audit log could not be written            | no          |
  | `INTERNAL`          | Any other error                               | no          |

  An empty or truncated search is still `ok: true`, with `total`, `shown`, and a
  `hint` to narrow or change the keyword.

- **Approval for risky actions.** `delete_abstract` asks for approval only when
  there is something to delete. The approval prompt shows a snippet of the
  abstract and the impact. A rejection can carry a reason, and the model is told
  not to try again unless asked.
- **Soft delete.** Deleting sets `deleted_at` and `deleted_by`; the row no longer
  appears in lists, search, tools, or pipelines.
- **Audit log.** Every tool call and every approval decision is written to
  `logs/audit.ndjson` (one JSON object per line, append-only): `ts`, `actor`,
  `sessionId`, `event`, `tool`, `args`, `outcome`, `code`, `durationMs`, and for
  approvals also `toolCallId`, `traceId`, and `reason`. `actor` comes from
  `AUDIT_ACTOR` or the OS username. A tool that changes data writes an `attempt`
  line before it runs and **does not run** if the audit log cannot be written; a
  read whose audit line fails does not return its data to the model.
- **Deterministic.** Queries are ordered by ID, the simulated latency is fixed, and
  the benchmark uses the lowest IDs. The cache prefix changes only through its run
  tag and the scenario's planned edit. The model's decision path can still differ
  between runs; that is bounded by `maxTurns`, the model and effort allow-list, and
  the instruction to follow `hint`.

### Local checks

```bash
bun run typecheck
bun run test
bun run lint
bun run format:check
```

The tests in [`src/agent/tools/research-tools.test.ts`](src/agent/tools/research-tools.test.ts) use a temporary
database and audit log, so they do not touch `research.sqlite`. `bun run test` also
runs the unit tests of the custom lint rules in [`tooling/oxlint/`](tooling/oxlint/).

`bun run lint` runs [oxlint](https://oxc.rs/docs/guide/usage/linter) with the strict
config in [`.oxlintrc.json`](.oxlintrc.json): the `correctness`, `suspicious`, and
`perf` categories, import cycles, and the custom `zstack/*` rules. Two of them
enforce the folder structure:

- `zstack/layer-boundaries`: `config`, `db`, and `privacy` import nothing else in
  `src/`; `providers` uses `privacy`; `loggers` uses `config` and `privacy`;
  `observability` uses `loggers`; `agent` and `pipelines` build on those; only
  `cli` and `server` sit on top.
- `zstack/vendor-boundaries`: each package stays in its folder (`bun:sqlite` in
  `db`, `@anvia/core/redaction` in `privacy`, `@anvia/openai` in `providers`,
  `@anvia/lens` in `observability`, `@anvia/logger` in `loggers`, `@anvia/studio`
  in `server`, `@clack/prompts` in `cli`).

The config also bans code comments (`zstack/no-comments`), so design notes live in
this README. `bun run lint:fix` and `bun run format` apply the automatic fixes.

## SQLite storage

By default the CLI and Studio use `research.sqlite` in the directory the command
runs from. Set `DB_PATH` to use another file.

Every successful extraction creates a new row. `original_text` stores the input
text as is, and extracted fields that the abstract does not mention are `null`.
Title comparison and explanation read existing rows without saving their
analysis to the database.

On startup the app reads [`src/db/schema.sql`](src/db/schema.sql) relative to
the SQLite module and creates the schema file only if it is missing.
Initialization adds the `original_text`, `deleted_at`, and `deleted_by` columns to
older databases without deleting data. Soft-deleted rows are hidden from every
read. Older rows without source text do not appear in the CLI list and must be
extracted again before they can be compared or explained.

Local SQLite files and their sidecars are ignored by Git.

## Folder structure

```text
lens/
├── docker-compose.yml             # Local Anvia Lens (official v0.20.1 stack, low-volume limits)
└── .env.example                   # Lens settings and secrets template (copy to lens/.env)
src/
├── cli/
│   ├── pipeline-cli.ts            # Interactive pipeline CLI (bun run start)
│   └── agent/                     # Observed agent CLI, Day 6 (bun run agent)
│       ├── index.ts               # Menu, command dispatch, signal handling, shutdown
│       ├── context.ts             # Session, trace context, abort, result-log helpers
│       └── commands/
│           ├── models.ts          # listModels() + allow-list
│           ├── reasoning.ts       # reasoningEffort low vs high
│           ├── bench.ts           # toolConcurrency 1 vs 3
│           ├── chat.ts            # Streamed chat with approval and feedback
│           └── cache.ts           # Bonus prompt cache, GPT vs DeepSeek
├── server/
│   ├── studio.ts                  # Local server and Anvia Studio (bun run studio)
│   ├── abstract-route.ts          # Form handler
│   └── assets/
│       ├── abstract.html          # Extraction and title comparison form
│       └── studio-layout.css      # Makes the Studio log panel scrollable
├── agent/
│   ├── research-agent.ts          # Research agent factory
│   ├── prompt-cache.ts            # Cache comparison agent and static collection prefix
│   └── tools/
│       ├── research-tools.ts      # Tool definitions and wrapper (timing, errors, audit)
│       ├── tool-results.ts        # Tool results and teaching errors
│       └── research-tools.test.ts # Tests for tool results, soft delete, audit
├── providers/
│   ├── gateway.ts                 # Shared OpenAI-compatible client and listModels()
│   ├── models.ts                  # Allow-list, guard, comparison models, pipeline model
│   ├── openai.ts                  # GPT models and their reasoning efforts
│   └── deepseek.ts                # DeepSeek models and their reasoning efforts
├── loggers/
│   ├── app-logger.ts              # Pino app log and logger observer
│   └── audit-logger.ts            # Append-only audit log
├── observability/
│   └── lens.ts                    # LensClient and the shared observers
├── privacy/
│   ├── redaction.ts               # Shared PII redactor and model request wrapper
│   └── redaction.test.ts          # Proves PII never reaches the provider
├── config/
│   └── paths.ts                   # Project root and logs/ directory
├── db/
│   ├── schema.sql                 # Table definition
│   └── sqlite.ts                  # Database setup and access
└── pipelines/
    ├── extract-abstraction.ts
    ├── match-topic.ts
    ├── explain-abstract.ts
    └── source-evidence.ts         # Quote normalization and checks
submission/                        # Day 8 evaluation log and Lens screenshot
tooling/
└── oxlint/                        # Custom zstack/* lint rules, plugin, and their tests
```

Restart Studio after changing `studio-layout.css`; the stylesheet is read when
the server starts.

## Reading the results

- **Title comparison:** the model scores each requested aspect: focus (35%),
  object (30%), method (20%), and context (15%). Flat fields such as `focusScore`,
  `focusEvidenceId` and `focusEvidence` keep ratings and citations together.
  Each aspect uses 1 for exact,
  0.75 for strong, 0.5 for partial, 0.25 for weak, and 0 for a mismatch. Every
  numeric score, including zero, needs a citation from the abstract. The pipeline
  checks sentence IDs and extracts the quotes from the normalized source text.
  An aspect absent from the title (`not_applicable`) or missing from the abstract
  (`not_stated`) scores `null`, not zero.
  `evidenceCoverage` divides the weight of scored aspects by the weight requested
  in the title. If coverage is below 60% or neither focus nor object can be scored,
  `relevance` is `insufficient_information` and `relevanceScore` is `null`.
  Otherwise the pipeline averages the scores using only their assessed weights.
  Without rounding, 0.75 or above is `relevant`, 0.50 to below 0.75 is
  `partially_relevant`, and below 0.50 is `not_relevant`. These thresholds
  are heuristics, not calibrated probabilities.
- **Explanation:** the model drafts and evaluates against the abstract; the code
  also checks that every quote appears in the source after whitespace
  normalization. If the evaluation fails, the pipeline revises once and checks
  again. Status `passed_model_review` means that check passed; `needs_review`
  means issues remain in `issues`.

## Limits of interpretation

- Topic relevance does not prove a hypothesis is right or that a paper is good.
- Comparison and explanation use only the abstract, not the full paper. Quotes
  help check the model's reasoning but do not guarantee its conclusions.
- Schemas check the shape of the data, not scientific truth. Abstract text and
  titles are treated as data, not instructions.
