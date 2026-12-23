import { findAbstraction, searchAbstractions, softDeleteAbstraction } from "../../db/sqlite.ts";

export type ToolErrorCode =
  | "NOT_FOUND"
  | "DELETED"
  | "NO_SOURCE"
  | "DB_BUSY"
  | "RATE_LIMITED"
  | "SOURCE_UNAVAILABLE"
  | "TIMEOUT"
  | "AUDIT_UNAVAILABLE"
  | "INTERNAL";

export type ToolFailure = {
  ok: false;
  code: ToolErrorCode;
  error: string;
  hint: string;
  retryable: boolean;
};

export function fail(
  code: ToolErrorCode,
  error: string,
  hint: string,
  retryable = false,
): ToolFailure {
  return { ok: false, code, error, hint, retryable };
}

export const SEARCH_LIMIT = 10;
const DONT_GUESS = "Do not guess another ID and do not call again with the same ID.";

export function searchAbstractsResult(query: string) {
  const { total, rows } = searchAbstractions(query, SEARCH_LIMIT);

  if (total === 0) {
    return {
      ok: true as const,
      query,
      total,
      shown: 0,
      results: rows,
      hint: `No abstract matches "${query}". Try one shorter keyword or a synonym, at most 2 more attempts. If it is still empty, tell the user the collection does not cover this topic yet; do not make up abstract content.`,
    };
  }

  return {
    ok: true as const,
    query,
    total,
    shown: rows.length,
    results: rows,
    hint:
      total > rows.length
        ? `Showing ${rows.length} of ${total} results (highest ID first). Narrow the keyword if the abstract you need is not in the list.`
        : "All results are shown. Use get_abstract with an ID from this list for details.",
  };
}

export function getAbstractResult(id: number) {
  const lookup = findAbstraction(id);
  switch (lookup.status) {
    case "not_found":
      return fail(
        "NOT_FOUND",
        `Abstract ID ${id} was not found.`,
        `${DONT_GUESS} If this ID came from the user, tell them it does not exist. If the user mentioned a topic, find the right ID with search_abstracts.`,
      );
    case "deleted":
      return fail(
        "DELETED",
        `Abstract ID ${id} was deleted at ${lookup.deletedAt}${lookup.deletedBy ? ` by ${lookup.deletedBy}` : ""}.`,
        `Its content can no longer be retrieved. Tell the user this abstract was deleted and when. ${DONT_GUESS}`,
      );
    case "no_source":
      return fail(
        "NO_SOURCE",
        `Abstract ID ${id} has no source text yet.`,
        "Its content cannot be read. Ask the user to extract this abstract again with `bun run start` → Extract an abstract. Do not make up its content.",
      );
    case "found": {
      const {
        id: foundId,
        background,
        objective,
        methodology,
        results,
        conclusion,
        keywords,
      } = lookup.abstraction;
      return {
        ok: true as const,
        id: foundId,
        background,
        objective,
        methodology,
        results,
        conclusion,
        keywords,
      };
    }
  }
}

export function describeDeleteApproval(id: number) {
  const lookup = findAbstraction(id);

  if (lookup.status !== "found") return undefined;

  const source = lookup.abstraction.original_text?.replace(/\s+/g, " ").trim() ?? "";
  const preview = source.length > 160 ? `${source.slice(0, 160)}…` : source;
  return `Delete abstract ID ${id}: "${preview}". The abstract will be hidden from lists, search, and every tool (soft delete); its row stays in the database and is recorded in the audit log.`;
}

export function deleteAbstractResult(id: number, actor: string, at: string) {
  if (softDeleteAbstraction(id, actor, at)) {
    return {
      ok: true as const,
      deletedId: id,
      deletedAt: at,
      deletedBy: actor,
      hint: `Abstract ID ${id} has been deleted. Confirm to the user; there is no need to call delete_abstract again.`,
    };
  }

  const lookup = findAbstraction(id);

  if (lookup.status === "deleted") {
    return fail(
      "DELETED",
      `Abstract ID ${id} was already deleted at ${lookup.deletedAt}${lookup.deletedBy ? ` by ${lookup.deletedBy}` : ""}; nothing was deleted.`,
      "Nothing to do. Tell the user this abstract is already deleted. Do not call delete_abstract again.",
    );
  }

  return fail(
    "NOT_FOUND",
    `Abstract ID ${id} was not found; nothing was deleted.`,
    `${DONT_GUESS} Tell the user that ID does not exist. If the user mentioned a topic, find the right ID with search_abstracts and ask for confirmation before deleting.`,
  );
}

export function toToolFailure(error: unknown): ToolFailure {
  const code =
    typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";

  if (error instanceof Error && error.message === "OpenAlex HTTP 429") {
    return fail(
      "RATE_LIMITED",
      "OpenAlex quota reached.",
      "Wait for quota renewal or configure OPENALEX_API_KEY before restarting.",
      true,
    );
  }

  if (
    error instanceof Error &&
    (error.message.startsWith("OpenAlex HTTP") || error.message === "Cannot reach OpenAlex.")
  ) {
    const timeout = error.cause instanceof Error && error.cause.name === "TimeoutError";
    return fail(
      timeout ? "TIMEOUT" : "SOURCE_UNAVAILABLE",
      error.message,
      "Check OpenAlex access and retry after a delay.",
      timeout || !error.message.startsWith("OpenAlex HTTP 4"),
    );
  }

  if (code.startsWith("SQLITE_BUSY") || code.startsWith("SQLITE_LOCKED")) {
    return fail(
      "DB_BUSY",
      "The database is busy with another process.",
      "Call the same tool once more. If it still fails, tell the user and do not retry.",
      true,
    );
  }

  return fail(
    "INTERNAL",
    `Internal error: ${error instanceof Error ? error.message : String(error)}`,
    "Do not retry this call. Tell the user the tool failed and include the message.",
  );
}
