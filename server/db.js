import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(dir, '..', 'data');
const dbPath = process.env.IHUB_DB ?? path.join(dataDir, 'ihub.db');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new Database(dbPath);

// WAL lets a reader (the 2s board poll) run while a writer commits, instead of
// blocking on it. foreign_keys is OFF by default in SQLite and must be set on
// every connection or the REFERENCES clauses in schema.sql do nothing.
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(fs.readFileSync(path.join(dir, 'schema.sql'), 'utf8'));

export const dbFile = dbPath;

/** ISO-8601 UTC — the one time format stored anywhere in this app. */
export const now = () => new Date().toISOString();

export const newId = () => crypto.randomUUID();
