import { appendFileSync, mkdirSync } from "node:fs";
import { userInfo } from "node:os";
import { dirname, join } from "node:path";
import { LOG_DIR } from "../config/paths.ts";
import { redactor } from "../privacy/redaction.ts";

export const AUDIT_LOG_PATH = Bun.env.AUDIT_LOG_PATH?.trim() || join(LOG_DIR, "audit.ndjson");

export function resolveActor() {
  const configured = Bun.env.AUDIT_ACTOR?.trim();

  if (configured) return configured;

  try {
    return userInfo().username;
  } catch {
    return "unknown";
  }
}

export type AuditContext = {
  actor: string;
  sessionId: string;
};

export type AuditEvent = AuditContext & {
  event: "tool_call" | "approval_decision";
  phase?: "attempt" | "result";
  tool: string;
  args: unknown;
  outcome?: "ok" | "error" | "cancelled" | "approved" | "rejected";
  code?: string;
  reason?: string;
  durationMs?: number;
  toolCallId?: string;
  traceId?: string;
};

export function writeAudit(event: AuditEvent) {
  const record = {
    ts: new Date().toISOString(),
    ...event,
    args: redactor.redact(event.args),
    reason: event.reason === undefined ? undefined : redactor.redactString(event.reason),
  };
  mkdirSync(dirname(AUDIT_LOG_PATH), { recursive: true });
  appendFileSync(AUDIT_LOG_PATH, `${JSON.stringify(record)}\n`);
  return record;
}
