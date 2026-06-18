/**
 * Database Setup (SQLite)
 *
 * This module initializes a local SQLite database using `better-sqlite3`.
 * It creates a `todos.db` file in the project root and ensures the `todos`
 * table exists on startup.
 *
 * SQLite was chosen over Prisma/Postgres for simplicity — no external
 * database server is required. The file is created automatically.
 */
import Database from "better-sqlite3";
import path from "path";

// Resolve the database file path relative to where the process is run
const dbPath = path.join(process.cwd(), "todos.db");
const db = new Database(dbPath);

// WAL (Write-Ahead Logging) mode allows concurrent reads while writing,
// which improves performance over the default rollback journal mode.
db.pragma("journal_mode = WAL");

// Auto-create the todos table on first run.
// Subsequent runs skip this thanks to IF NOT EXISTS.
db.exec(`
  CREATE TABLE IF NOT EXISTS todos (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    dueDate TEXT,
    createdAt TEXT NOT NULL DEFAULT (datetime('now')),
    updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
  )
`);

export { db };