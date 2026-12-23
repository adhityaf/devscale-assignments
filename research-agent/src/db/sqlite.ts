import { Database, constants } from "bun:sqlite";
import { readFileSync } from "node:fs";

const schemaVersion = 1;
const schemaFile = new URL("./schema.sql", import.meta.url);
const legacyColumns = {
  original_text: "TEXT",
  deleted_at: "TEXT",
  deleted_by: "TEXT",
  paper_id: "INTEGER REFERENCES papers (id)",
  created_at: "TEXT",
} as const;

function needsMigration(db: Database) {
  const { user_version: version } = db
    .query<{ user_version: number }, []>("PRAGMA user_version")
    .get()!;

  if (version !== 0 && version !== schemaVersion) {
    throw new Error(`Unsupported database schema version: ${version}`);
  }

  return version !== schemaVersion;
}

export function openDatabase(
  path: string,
  flags = constants.SQLITE_OPEN_READWRITE | constants.SQLITE_OPEN_CREATE,
): Database {
  const db = new Database(path, flags);
  try {
    db.run("PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA trusted_schema = OFF;");
    const migrate = needsMigration(db);

    if ((flags & constants.SQLITE_OPEN_READONLY) !== 0) {
      if (migrate)
        throw new Error("Workspace database must be opened with write access to upgrade.");

      return db;
    }

    db.run("PRAGMA journal_mode = WAL");

    if (migrate) {
      db.transaction(() => {
        if (!needsMigration(db)) return;

        const columns = db.query<{ name: string }, []>("PRAGMA table_info(abstractions)").all();

        if (columns.length) {
          for (const [name, type] of Object.entries(legacyColumns)) {
            if (!columns.some((column) => column.name === name)) {
              db.run(`ALTER TABLE abstractions ADD COLUMN ${name} ${type}`);
            }
          }
        }

        db.run(readFileSync(schemaFile, "utf8"));

        if (db.query("PRAGMA foreign_key_check").get()) {
          throw new Error("Database upgrade failed its foreign key check.");
        }

        db.run(`PRAGMA user_version = ${schemaVersion}`);
      }).immediate();
    }

    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

let defaultDatabase: Database | undefined;

function getDefaultDatabase(): Database {
  return (defaultDatabase ??= openDatabase(Bun.env.DB_PATH ?? "research.sqlite"));
}

export function initializeDatabase() {
  getDefaultDatabase();
}

export function saveAbstraction(abstraction: {
  background: string | null;
  objective: string | null;
  methodology: string | null;
  results: string | null;
  conclusion: string | null;
  keywords: string | null;
  original_text: string;
}) {
  const statement = getDefaultDatabase().query(
    `INSERT INTO abstractions (
      background, objective, methodology, results, conclusion, keywords, original_text, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
  );

  const saved = statement.run(
    abstraction.background,
    abstraction.objective,
    abstraction.methodology,
    abstraction.results,
    abstraction.conclusion,
    abstraction.keywords,
    abstraction.original_text,
  );

  return saved.lastInsertRowid;
}

export type StoredAbstraction = {
  id: number;
  original_text: string | null;
  background: string | null;
  objective: string | null;
  methodology: string | null;
  results: string | null;
  conclusion: string | null;
  keywords: string | null;
  deleted_at: string | null;
  deleted_by: string | null;
};

export function listAbstractions() {
  return getDefaultDatabase()
    .query<{ id: number; preview: string }, []>(`
    SELECT id, substr(original_text, 1, 160) AS preview
    FROM abstractions
    WHERE original_text IS NOT NULL AND trim(original_text) <> ''
      AND deleted_at IS NULL
    ORDER BY id DESC
  `)
    .all();
}

const SEARCH_WHERE = `
  deleted_at IS NULL
  AND (original_text LIKE ?1 ESCAPE '\\'
    OR objective LIKE ?1 ESCAPE '\\'
    OR keywords LIKE ?1 ESCAPE '\\')`;

function likePattern(query: string) {
  return `%${query.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

export function searchAbstractions(query: string, limit: number) {
  const pattern = likePattern(query);
  const db = getDefaultDatabase();
  const total =
    db
      .query<{ total: number }, [string]>(
        `SELECT COUNT(*) AS total FROM abstractions WHERE ${SEARCH_WHERE}`,
      )
      .get(pattern)?.total ?? 0;
  const rows = db
    .query<{ id: number; preview: string; keywords: string | null }, [string, number]>(`
    SELECT id, substr(original_text, 1, 160) AS preview, keywords
    FROM abstractions
    WHERE ${SEARCH_WHERE}
    ORDER BY id DESC
    LIMIT ?2
  `)
    .all(pattern, limit);
  return { total, rows };
}

export type AbstractionLookup =
  | { status: "found"; abstraction: StoredAbstraction }
  | { status: "not_found" }
  | { status: "deleted"; deletedAt: string; deletedBy: string | null }
  | { status: "no_source" };

export function findAbstraction(id: number): AbstractionLookup {
  const abstraction = getDefaultDatabase()
    .query<StoredAbstraction, [number]>(`
      SELECT id, original_text, background, objective, methodology, results, conclusion, keywords,
        deleted_at, deleted_by
      FROM abstractions WHERE id = ?
    `)
    .get(id);

  if (!abstraction) return { status: "not_found" };

  if (abstraction.deleted_at) {
    return {
      status: "deleted",
      deletedAt: abstraction.deleted_at,
      deletedBy: abstraction.deleted_by,
    };
  }

  if (!abstraction.original_text?.trim()) return { status: "no_source" };

  return { status: "found", abstraction };
}

export function softDeleteAbstraction(id: number, actor: string, at: string) {
  return (
    getDefaultDatabase()
      .query(
        "UPDATE abstractions SET deleted_at = ?, deleted_by = ? WHERE id = ? AND deleted_at IS NULL",
      )
      .run(at, actor, id).changes > 0
  );
}

export function getAbstraction(id: number): StoredAbstraction {
  const lookup = findAbstraction(id);
  switch (lookup.status) {
    case "found":
      return lookup.abstraction;
    case "not_found":
      throw new Error(`Abstract with ID ${id} was not found.`);
    case "deleted":
      throw new Error(`Abstract with ID ${id} was deleted at ${lookup.deletedAt}.`);
    case "no_source":
      throw new Error(
        `Abstract with ID ${id} has no source text yet. Extract this abstract again.`,
      );
  }
}
