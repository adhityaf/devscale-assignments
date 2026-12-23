import { cancel, intro, log, outro, select } from "@clack/prompts";
import { initializeDatabase } from "../../db/sqlite.ts";
import { APP_LOG_PATH, logger } from "../../loggers/app-logger.ts";
import { AUDIT_LOG_PATH } from "../../loggers/audit-logger.ts";
import { lens, LENS_CAPTURE_MODE } from "../../observability/lens.ts";
import { runResearchCli } from "../web-research.ts";
import { benchmarkConcurrency } from "./commands/bench.ts";
import { promptCache } from "./commands/cache.ts";
import { chat } from "./commands/chat.ts";
import { showModels } from "./commands/models.ts";
import { compareReasoning } from "./commands/reasoning.ts";
import {
  abortActiveRun,
  ACTOR,
  AGENT_MODEL,
  answer,
  appLog,
  Cancelled,
  errorMessage,
  requireTty,
  SESSION_ID,
  withAbort,
} from "./context.ts";

const COMMANDS = {
  models: showModels,
  reasoning: compareReasoning,
  bench: benchmarkConcurrency,
  chat,
  cache: promptCache,
  research: (args: string[]) => runResearchCli(args, withAbort),
} as const;

type Command = keyof typeof COMMANDS;

function isCommand(value: string): value is Command {
  return Object.hasOwn(COMMANDS, value);
}

async function menu() {
  requireTty();
  log.info("Use ↑/↓ and Enter to choose. Ctrl+C to quit.");
  while (true) {
    const action = await answer(
      select<Command | "exit">({
        message: "What do you want to do?",
        options: [
          { value: "models", label: "List models", hint: "listModels() + allow-list" },
          { value: "reasoning", label: "Compare reasoning effort", hint: "low vs high" },
          { value: "bench", label: "Benchmark toolConcurrency", hint: "1 vs 3" },
          { value: "chat", label: "Chat with the agent", hint: "tools + approval + feedback" },
          {
            value: "cache",
            label: "Bonus: prompt cache",
            hint: "GPT vs DeepSeek, 3 scenarios × 3 attempts",
          },
          {
            value: "research",
            label: "Academic research",
            hint: "discover papers and research gaps",
          },
          { value: "exit", label: "Exit" },
        ],
      }),
    );

    if (action === "exit") return;

    try {
      await runCommand(action);
    } catch (error) {
      if (error instanceof Cancelled) throw error;

      log.error(errorMessage(error));
    }
  }
}

async function runCommand(command: Command, args: string[] = []) {
  const startedAt = performance.now();
  appLog.info("command started", { command });
  try {
    if (command === "research") {
      await COMMANDS.research(args);
    } else {
      initializeDatabase();
      await COMMANDS[command]();
    }

    appLog.info("command finished", {
      command,
      durationMs: Math.round(performance.now() - startedAt),
    });
  } catch (error) {
    if (error instanceof Cancelled) {
      appLog.warn("command cancelled", { command });
    } else {
      appLog.error("command failed", { command, error: errorMessage(error) });
    }

    throw error;
  }
}

async function shutdown() {
  await logger.flush();
  await lens.close();
}

async function main() {
  intro("Academic Research Assistant");
  log.info(
    `Model: ${AGENT_MODEL} · Lens: ${lens.enabled ? `enabled (${LENS_CAPTURE_MODE} capture, redacted)` : "disabled (ANVIA_LENS_* empty)"} · session: ${SESSION_ID}`,
  );
  log.info(`Actor: ${ACTOR} · audit log: ${AUDIT_LOG_PATH} · app log: ${APP_LOG_PATH}`);
  appLog.info("session started", { model: AGENT_MODEL, lens: lens.enabled });
  const command = process.argv[2];

  if (command === undefined) {
    await menu();
  } else if (isCommand(command)) {
    await runCommand(command, process.argv.slice(3));
  } else {
    throw new Error(`Unknown command: ${command}. Options: ${Object.keys(COMMANDS).join(", ")}`);
  }

  outro("Session finished.");
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    if (abortActiveRun()) return;

    appLog.warn("session interrupted", { signal });
    void shutdown().finally(() => process.exit(signal === "SIGINT" ? 130 : 143));
  });
}

try {
  await main();
} catch (error) {
  if (error instanceof Cancelled) {
    cancel("Session cancelled.");
  } else {
    console.error(errorMessage(error));
    process.exitCode = 1;
  }
} finally {
  appLog.info("session ended", { exitCode: process.exitCode ?? 0 });
  await shutdown();
}
