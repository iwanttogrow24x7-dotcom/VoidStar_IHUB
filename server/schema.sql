-- Room Rotation Tracker — schema (spec §6, SQLite form)
--
-- SQLite has no UUID / ENUM / TIMESTAMP types: ids are TEXT holding a UUID
-- string, enums are TEXT with a CHECK constraint, times are TEXT holding
-- ISO-8601 UTC. Foreign keys need PRAGMA foreign_keys = ON per connection —
-- see db.js.

CREATE TABLE IF NOT EXISTS events (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rooms (
  id         TEXT PRIMARY KEY,
  event_id   TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS people (
  id               TEXT PRIMARY KEY,
  event_id         TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  -- Denormalised purely for cheap sorting in the priority queue (§6). Kept in
  -- step with the visits table by the exit / undo-exit transactions.
  visit_count      INTEGER NOT NULL DEFAULT 0,
  -- §3 rules 2-4 collapse to this one column: a person may hold at most one
  -- non-done visit across the ENTIRE event, and UNIQUE stops two rooms from
  -- ever pointing at the same visit.
  current_visit_id TEXT NULL UNIQUE,
  created_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS visits (
  id               TEXT PRIMARY KEY,
  person_id        TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  room_id          TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  status           TEXT NOT NULL CHECK (status IN ('waiting', 'in_progress', 'done')),
  started_at       TEXT NULL,
  ended_at         TEXT NULL,
  duration_seconds INTEGER NULL,
  -- §3 rule 1: a person can never visit the same room twice, ever.
  UNIQUE (person_id, room_id)
);

CREATE INDEX IF NOT EXISTS ix_rooms_event  ON rooms(event_id);
CREATE INDEX IF NOT EXISTS ix_people_event ON people(event_id);

-- Names are unique per event, case-insensitively. Without this, re-importing a
-- corrected roster CSV — or double-clicking Import — silently duplicates every
-- person, and the duplicates then have to be walked through every room before
-- the event can finish. Inserts use INSERT OR IGNORE so a re-import is a no-op
-- rather than an error.
CREATE UNIQUE INDEX IF NOT EXISTS ux_rooms_name
  ON rooms(event_id, name COLLATE NOCASE);
CREATE UNIQUE INDEX IF NOT EXISTS ux_people_name
  ON people(event_id, name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS ix_visits_room  ON visits(room_id);
CREATE INDEX IF NOT EXISTS ix_visits_person ON visits(person_id);

-- The two 1-slot rules from §2, enforced by the database rather than by
-- application logic: a room may hold at most one In-Progress visit and at most
-- one Waiting visit at a time. Partial unique indexes do this exactly.
CREATE UNIQUE INDEX IF NOT EXISTS ux_room_in_progress
  ON visits(room_id) WHERE status = 'in_progress';

CREATE UNIQUE INDEX IF NOT EXISTS ux_room_waiting
  ON visits(room_id) WHERE status = 'waiting';
