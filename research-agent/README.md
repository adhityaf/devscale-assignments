# Research Agent — Day 8

Given a topic, the agent searches public sources, reads relevant pages, computes a quantitative finding in a disposable Docker container, and saves a cited Markdown report in `./output/`.

## Run web research

1. Install Bun 1.4.3+ and start Docker. From this folder, run `bun install --frozen-lockfile`.
2. Copy `.env.example` to `.env`. Set `BASE_URL` and `API_KEY` for an OpenAI-compatible gateway. Set `RESEARCH_MODEL` if the gateway does not serve `gpt-6-luna`. Set `TAVILY_API_KEY` for broad web search; otherwise discovery uses English Wikipedia. Fetch can read public HTTP(S) sources beyond Wikipedia.
3. Start Lens using the [setup below](#producing-the-submission). Research can run without Lens; evals require the Lens URL and project keys.

```sh
bun run research "Use Apollo 11 and Apollo 12 landing dates to calculate the elapsed days between both landings."
bun run eval
```

Use a question with a quantitative comparison. Each completed run prints a `Usage:` line with token counts and tool statistics. Every run needs a successful search, fetch, and sandbox calculation before it can save a report. Docker has no network; the host filesystem writer receives only the final report after the secret guardrail allows it. The sandbox is destroyed even when research fails.

The eval suite runs the same research workflow on two topics and grades the saved Markdown with `notBlank`, three `toolCalled` checks, and one LLM judge. It reports scores to Lens and exits nonzero for failed cases or reporter errors. Use the printed trace IDs to find scores in Lens. Only publish reports and logs that have been reviewed.

### Day 8 submission

- Generated reports: [Apollo landing gap](output/apollo-landing-gap.md) and [Bitcoin block subsidy](output/bitcoin-emission-halving.md).
- [Terminal evidence](submission/day-8-eval.txt): `usageHook` output, trace IDs, and eval results.
- [Lens screenshot](submission/day-8-lens.webp): 100% pass, 2 cases, 10 results.

## Day 6 starter (retained)

Cited below are the original CLI commands, pipeline documentation, and Day 6 evidence. They are separate from the web research workflow.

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

### Producing the submission

Start Lens first, so every run below sends its trace. The compose file lives in
[`lens/`](lens/): copy `lens/.env.example` to `lens/.env`, generate every secret it
lists, then run `docker compose up -d` from `lens/`. Open `http://localhost`,
create the owner account and a project, and copy the project keys into this
folder's `.env` (`ANVIA_LENS_*`).

Every submit item is collected in [`submission/`](submission/), one Markdown page per
item (`1-typecheck.md` to `5-prompt-cache.md`). The CLI writes raw results to `logs/`
(ignored by Git); the pages in `submission/`, each with a result summary and the
cleaned console output, are the evidence.

1. **`bun run typecheck` passes.** Also run `bun run test`. Output:
   `submission/1-typecheck.md`.
2. **Concurrency timing log.** Run `BENCH_RUNS=3 bun run agent bench`. The result
   holds every run, the per-tool timeline, and the median summary; compare
   `medianToolWallMs`.
3. **Reasoning usage diff.** Run `bun run agent reasoning`. The result holds both
   rows and the `high - low` diff.
4. **Lens traceId + screenshot.** Run `bun run agent chat`, ask a question, and
   answer the feedback prompt. The CLI prints the `traceId`, and the
   `user-feedback` score is attached to it. Open that trace in Lens, take a
   screenshot of the trace tree with the score, and save it as
   `submission/4-lens-trace.png`. The `bench` and `reasoning` results also carry a
   `traceId` per run.
5. **Bonus.** Run `bun run agent cache`. The bonus asks for an Anthropic
   `promptCache` hit, but the gateway serves no Anthropic models, so this mode
   shows the same idea with GPT and DeepSeek, whose providers cache a repeated
   prefix automatically. Three scenarios run three attempts each: the same prompt,
   a different question from attempt 2, and an edited middle of the instructions
   from attempt 2. A hit shows `cachedInputTokens > 0`.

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
submission/                        # Day 6 submit evidence, one page per submit item
tooling/
└── oxlint/                        # Custom zstack/* lint rules, plugin, and their tests
```

Restart Studio after changing `studio-layout.css`; the stylesheet is read when
the server starts.

## Reading the results

- **Title comparison:** the model rates focus, object, method, and context, then
  gives a relevance verdict, a reason, uncovered aspects, and a recommendation.
  `not_stated` means the information is not mentioned; `mismatch` means the source
  states something different. The code checks that all four aspects and the
  evidence IDs are present, then takes quotes from the source sentences with
  whitespace normalized. The verdict and recommendation come from the model, not
  from a router or a score computed in code.
- **Explanation:** the model drafts and evaluates against the abstract; the code
  also checks that every quote appears in the source after whitespace
  normalization. If the evaluation fails, the pipeline revises once and checks
  again. Status `passed_model_review` means that check passed; `needs_review`
  means issues remain in `review.issues`.

## Limits of interpretation

- Topic relevance does not prove a hypothesis is right or that a paper is good.
- Comparison and explanation use only the abstract, not the full paper. Quotes
  help check the model's reasoning but do not guarantee its conclusions.
- Schemas check the shape of the data, not scientific truth. Abstract text and
  titles are treated as data, not instructions.
