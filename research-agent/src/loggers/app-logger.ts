import { createLoggerObserver, createPinoLogger, type LogLevel } from "@anvia/logger";
import { join } from "node:path";
import { redactor } from "../privacy/redaction.ts";
import { LOG_DIR } from "../config/paths.ts";

const LEVELS = ["trace", "debug", "info", "warn", "error", "fatal", "silent"] as const;

function parseLevel(raw: string | undefined): LogLevel {
  const value = raw?.trim().toLowerCase();

  if (!value) return "info";

  if ((LEVELS as readonly string[]).includes(value)) return value as LogLevel;

  throw new Error(`LOG_LEVEL must be one of ${LEVELS.join(", ")}, not "${raw}".`);
}

export const APP_LOG_PATH = Bun.env.APP_LOG_PATH?.trim() || join(LOG_DIR, "anvia.ndjson");

export const logger = createPinoLogger({
  name: Bun.env.ANVIA_LENS_SERVICE_NAME?.trim() || "researcher-agent",
  level: parseLevel(Bun.env.LOG_LEVEL),
  filePath: APP_LOG_PATH,
  fileMode: 0o600,
  pinoOptions: {
    formatters: {
      log: (record) => redactor.redactObject(record),
    },
  },
});

export const loggerObserver = createLoggerObserver({
  logger,
  includeRequest: false,
  includeResponse: false,
  includeOutput: false,
  includeToolResult: false,
  includeErrorStack: false,
});
