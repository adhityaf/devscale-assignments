import {
  autocomplete,
  cancel,
  confirm,
  intro,
  isCancel,
  log,
  note,
  outro,
  select,
  spinner,
  text,
} from "@clack/prompts";
import { stripVTControlCharacters } from "node:util";
import { extractAbstraction } from "../pipelines/extract-abstraction.ts";
import { matchTopic } from "../pipelines/match-topic.ts";
import { explainAbstract } from "../pipelines/explain-abstract.ts";
import { initializeDatabase, listAbstractions } from "../db/sqlite.ts";

class Cancelled extends Error {}

async function answer<T>(prompt: Promise<T>): Promise<Exclude<T, symbol>> {
  const value = await prompt;

  if (isCancel(value)) throw new Cancelled();

  return value as Exclude<T, symbol>;
}

function showResult(title: string, result: unknown) {
  note(JSON.stringify(result, null, 2), title);
}

const CLIPBOARD_COMMANDS: Partial<Record<NodeJS.Platform, string[][]>> = {
  darwin: [["pbpaste"]],
  win32: [["powershell", "-NoProfile", "-Command", "Get-Clipboard -Raw"]],
  linux: [
    ["wl-paste", "--no-newline"],
    ["xclip", "-selection", "clipboard", "-o"],
    ["xsel", "--clipboard", "--output"],
  ],
};

async function readClipboard(): Promise<string> {
  for (const command of CLIPBOARD_COMMANDS[process.platform] ?? []) {
    try {
      const child = Bun.spawn(command, { stdout: "pipe", stderr: "ignore" });
      const [output, exitCode] = await Promise.all([
        new Response(child.stdout).text(),
        child.exited,
      ]);

      if (exitCode === 0) return output;
    } catch {}
  }
  throw new Error(
    'Could not read the clipboard on this system. Save the abstract as a .txt file and choose "Read a text file".',
  );
}

function previewSource(source: string) {
  const flat = source.replace(/\s+/g, " ").trim();
  const snippet = flat.length > 300 ? `${flat.slice(0, 300)}…` : flat;
  return `${snippet}\n\n${flat.length.toLocaleString("en-US")} characters`;
}

async function runStage<T>(message: string, run: () => Promise<T>): Promise<T> {
  const progress = spinner();
  progress.start(message);
  try {
    const result = await run();
    progress.stop("Done.");
    return result;
  } catch (error) {
    progress.error("Failed.");
    throw error;
  }
}

async function chooseAbstract() {
  const abstracts = listAbstractions();

  if (abstracts.length === 0) {
    log.warn("No abstracts with source text yet. Choose Extract an abstract first.");
    return null;
  }

  return answer(
    autocomplete({
      message: "Choose a stored abstract (type to search)",
      options: [
        { value: null, label: "Back to menu" },
        ...abstracts.map((abstract) => ({
          value: abstract.id,
          label: `#${abstract.id} — ${stripVTControlCharacters(abstract.preview).replace(/\s+/g, " ").trim()}`,
        })),
      ],
    }),
  );
}

async function askTitle() {
  return (
    await answer(
      text({
        message: "What is your research title?",
        placeholder: "A Comparative Analysis of gRPC and ZeroMQ",
        validate: (value) => {
          const title = value?.trim() ?? "";

          if (!title) return "The title must not be empty.";

          if (title.length > 2000) return "At most 2,000 characters.";

          return undefined;
        },
      }),
    )
  ).trim();
}

async function extract() {
  const sourceType = await answer(
    select({
      message: "Where should the abstract come from?",
      options: [
        {
          value: "clipboard",
          label: "Use the copied text (clipboard)",
          hint: "copy the abstract first",
        },
        { value: "file", label: "Read a text file (.txt)" },
        { value: "back", label: "Back to menu" },
      ],
    }),
  );

  if (sourceType === "back") return;

  let source: string;

  if (sourceType === "file") {
    const filename = await answer(
      text({
        message: "Path to the abstract text file",
        placeholder: "./abstract.txt",
        validate: (value) => (!value?.trim() ? "The file path must not be empty." : undefined),
      }),
    );
    source = await Bun.file(filename.trim()).text();

    if (!source.trim()) throw new Error("The abstract file is empty.");
  } else {
    source = await readClipboard();

    if (!source.trim())
      throw new Error("The clipboard is empty. Copy the abstract text first, then try again.");
  }

  note(previewSource(source), "Abstract to extract");
  const approved = await answer(
    confirm({
      message:
        "Send this abstract to the model API and save the result to the DB? Provider charges may apply.",
      initialValue: true,
    }),
  );

  if (!approved) return;

  const result = await runStage("Extracting the abstract and saving the result…", () =>
    extractAbstraction.run({ input: { text: source } }),
  );
  showResult(`Extraction result — ID ${result.output.id}`, result.output);
}

async function match(abstractionId: number, title: string) {
  const result = await runStage("The LLM is comparing the title with the abstract…", () =>
    matchTopic.run({ input: { abstractionId, title } }),
  );
  showResult("Topic match result", result.output);
  log.info("A topic match is not an assessment of the paper's scientific quality.");
}

async function explain(abstractionId: number) {
  const result = await runStage("Drafting, evaluating, and checking the explanation…", () =>
    explainAbstract.run({ input: { abstractionId } }),
  );
  showResult("Abstract explanation", result.output);
}

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error(
      "The CLI needs an interactive terminal. Run bun run start directly in a terminal.",
    );
  }

  initializeDatabase();
  intro("Scientific abstract reader");
  log.info("Use ↑/↓ and Enter to choose. Ctrl+C to quit. Analysis uses the model API.");
  while (true) {
    const action = await answer(
      select({
        message: "What do you want to do?",
        options: [
          { value: "extract", label: "Extract an abstract", hint: "paste text or read a file" },
          { value: "match", label: "Match a research title", hint: "choose a stored abstract" },
          { value: "explain", label: "Explain an abstract", hint: "explanation and evaluation" },
          { value: "exit", label: "Exit" },
        ],
      }),
    );

    if (action === "exit") break;

    try {
      if (action === "extract") {
        await extract();
      } else {
        const id = await chooseAbstract();

        if (id === null) continue;

        if (action === "match") await match(id, await askTitle());
        else await explain(id);
      }
    } catch (error) {
      if (error instanceof Cancelled) throw error;

      log.error(stripVTControlCharacters(error instanceof Error ? error.message : String(error)));
      log.info("Back to the menu. Extractions already saved are still available.");
    }
  }
  outro("Session finished.");
}

main().catch((error: unknown) => {
  if (error instanceof Cancelled) {
    cancel("Session cancelled.");
    return;
  }

  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
