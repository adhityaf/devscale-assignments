import { Database } from "bun:sqlite";
import { writeFile } from "node:fs/promises";

const schemaFile = Bun.file(new URL("./schema.sql", import.meta.url));

if (!(await schemaFile.exists())) {
  try {
    await writeFile(
      new URL("./schema.sql", import.meta.url),
      `CREATE TABLE IF NOT EXISTS abstractions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  original_text TEXT,
  background TEXT,
  objective TEXT,
  methodology TEXT,
  results TEXT,
  conclusion TEXT,
  keywords TEXT,
  deleted_at TEXT,
  deleted_by TEXT
);
`,
      { flag: "wx" },
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
}

const schema = await Bun.file(new URL("./schema.sql", import.meta.url)).text();

const db = new Database(Bun.env.DB_PATH ?? "research.sqlite", { create: true });

export function initializeDatabase() {
  db.run(schema);
  const columns = db.query<{ name: string }, []>("PRAGMA table_info(abstractions)").all();
  for (const column of ["original_text", "deleted_at", "deleted_by"]) {
    if (!columns.some((existing) => existing.name === column)) {
      db.run(`ALTER TABLE abstractions ADD COLUMN ${column} TEXT`);
    }
  }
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
  const statment = db.query(
    `INSERT INTO abstractions (background, objective, methodology, results, conclusion, keywords, original_text) VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );

  const saved = statment.run(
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
  return db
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
  const abstraction = db
    .query<StoredAbstraction, [number]>("SELECT * FROM abstractions WHERE id = ?")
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
    db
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
