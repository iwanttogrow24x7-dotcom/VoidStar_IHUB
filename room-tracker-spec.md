# Room Rotation Tracker — Build Specification

## 1. Purpose

A live, multi-user dashboard that assigns people to rooms in rotation, ensuring:
- Every person visits every room **exactly once**.
- No room sits idle if there's an eligible person to fill it.
- All state changes (assign, start, exit) are visible in real time to every connected viewer.

This is a **configurable** system — room count, person count, room names, and person names are all set per event at setup time. Nothing about counts should be hardcoded.

---

## 2. Core Concept

For an event with **N rooms** and **M people**, total sessions required = N × M (each person visits each room once). Rooms run concurrently; people rotate through via a Waiting slot (staged next-in-line) and a Pending pool (everyone else still eligible for that room).

### Per-room row layout (exactly this structure):

```
Room X | [In-Progress: 1 slot] | [Waiting: 1 slot] | [Pending: filtered list] | [Done: append-only history →]
```

Example from the spec conversation:
```
Room 1 | in-progress: Person 2 | waiting: Person 3 | pending: 4, 5, 6 | done: 7 (1:30–2:30, 60min), 1 (...)
Room 2 | in-progress: Person X | waiting: Person Y | pending: ...     | done: ...
```

Each room maintains its own **view** of Waiting/Pending/Done, but all views derive from one shared source of truth (person state + visit history) — never store per-room lists independently, or they will drift out of sync.

---

## 3. Person State Machine

Each person has exactly ONE active state at any time, across the **entire event** (not per room):

```
NOT_STARTED -> WAITING (staged in room X) -> IN_PROGRESS (timer running in room X) -> DONE (in room X)
```

- A person can only be in one non-done state at a time, globally. Enforce via a single nullable `current_visit_id` on the person record — must be null before any new assignment.
- Assignment (drag-and-drop into a room's Waiting slot) and "entering" the room are effectively the same action in this system — there is no idle "assigned but not yet started" state. When a person is placed into a room, they are considered started; **manually clicking Start begins the timer**, and manually clicking **Exit ends it**.
- On Exit: the block moves from In-Progress to the **end of that room's Done history** (rightmost), marked complete, with the elapsed duration stored and displayed on the block.

### Hard rules (enforce server-side, not just in the UI):
1. A person cannot visit the same room twice, ever. (`UNIQUE(person_id, room_id)` constraint on visits.)
2. A person cannot be Waiting in more than one room simultaneously.
3. A person cannot be In-Progress in more than one room simultaneously.
4. A person cannot be Waiting in one room AND In-Progress in another simultaneously.
   (Rules 2–4 collapse to: one non-null `current_visit_id` per person, period.)

---

## 4. Assignment Logic

### Auto-fill (when a room's Waiting slot is empty):
Pull from that room's **eligible pending pool** = all people who:
- Have NOT already visited this room, AND
- Are currently in `NOT_STARTED` state (no active visit elsewhere).

Sort eligible pool by:
1. **Fewest total rooms visited so far** (ascending) — priority to people who've visited less.
2. **Tie-break: longest-waiting first** (FIFO by time since they became eligible/idle).

Assign the top of that sorted list into the empty Waiting slot automatically.

### Edge case — near the end of the rotation:
Since every person must hit every room exactly once, late in the event some rooms may have **no eligible pending people left** (everyone who still needs that room is currently active in another room). In this case: **leave the Waiting slot empty** and visually flag it (e.g., dashed border or "no eligible person available") rather than trying to force an assignment. This is expected and resolves itself as other rooms free people up. Do not over-engineer a full bipartite-matching solver for this — manual drag-and-drop is the intended escape hatch for these rare tail-end cases.

### Manual drag-and-drop:
- Admins can drag any Pending person into any room's Waiting slot.
- **Reject the drop** (with a clear inline reason) if:
  - That person has already visited this room, OR
  - That person currently has a non-null `current_visit_id` (active elsewhere).
- Valid drops are enforced identically whether triggered by auto-fill suggestion or manual drag.

---

## 5. Visual States (color coding)

| State | Color |
|---|---|
| In-Progress (timer running) | Orange |
| Waiting (staged, not yet started) | Yellow |
| Done (complete) | Green |

Each block should display: person name, and (once done) start time, end time, and total duration.

---

## 6. Data Model (SQLite)

SQLite, in WAL mode, with a single database file living next to the server
process. See Section 10 for why SQLite rather than Postgres.

SQLite has no native `UUID`, `ENUM`, or `TIMESTAMP` types — ids are TEXT
holding a UUID string, enums are TEXT with a `CHECK` constraint, and times are
TEXT holding ISO-8601 UTC. `PRAGMA foreign_keys = ON` must be set on every
connection; SQLite does not enforce foreign keys by default.

```sql
events (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL
)

rooms (
  id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events, name TEXT NOT NULL,
  created_at TEXT NOT NULL
)

people (
  id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events, name TEXT NOT NULL,
  visit_count INTEGER NOT NULL DEFAULT 0,  -- denormalized counter, updated on completion
  current_visit_id TEXT NULL UNIQUE,       -- enforces "only one active state" rule
  created_at TEXT NOT NULL
)

visits (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people, room_id TEXT NOT NULL REFERENCES rooms,
  status TEXT NOT NULL CHECK (status IN ('waiting','in_progress','done')),
  started_at TEXT NULL,
  ended_at TEXT NULL,
  duration_seconds INTEGER NULL,
  UNIQUE(person_id, room_id)               -- enforces "no repeat room visits" at DB level
)
```

Notes:
- `visit_count` is denormalized purely for cheap sorting in the priority queue; recompute via trigger or application logic on every `done` transition.
- Pending lists per room are **never stored** — always computed live as:
  ```sql
  SELECT * FROM people
  WHERE event_id = :event_id
    AND current_visit_id IS NULL
    AND id NOT IN (SELECT person_id FROM visits WHERE room_id = :room_id)
  ORDER BY visit_count ASC, created_at ASC; -- created_at as FIFO tiebreak
  ```

- Data persists indefinitely — no auto-expiry. Only a manual "delete/archive event" admin action removes data.

---

## 7. Live Sync — DECIDED: polling, not WebSockets

**Decision: short polling. No WebSockets, no Socket.io.** An earlier draft of this
spec called for WebSockets; that was reconsidered and dropped.

- Every connected browser calls `GET /api/board/:eventId` every **2 seconds** and
  receives the **full board state** — all rooms with their In-Progress / Waiting /
  Pending / Done views, derived server-side from the shared source of truth.
- Flow: client action -> server validates + writes to SQLite -> next poll (≤2s
  later) picks up the change on every other machine.
- Rationale: with a handful of viewers on one venue LAN (Section 10), a full-state
  poll costs far less complexity than a connection lifecycle, reconnect handling,
  and diff broadcasting — and returning the whole board every time makes drift
  between viewers structurally impossible, since no client ever accumulates state
  from incremental messages.
- Sending the full board, not a diff, is deliberate. Do not "optimise" this into a
  diff protocol without a measured reason.

---

## 8. Drag-and-Drop UI Behavior

- Person blocks (Pending) are draggable.
- Valid drop targets: only a room's Waiting slot, and only if that room+person combination passes the eligibility check (Section 4).
- Invalid drop targets should be visually disabled/greyed when a drag starts (compute eligibility client-side for immediate feedback, but **always re-validate server-side** before committing — client-side checks are UX only, not security).
- On successful drop: broadcast the new state to all connected viewers immediately.

---

## 9. Event Setup / Configuration

- Fresh roster per event — no persistent master list of people/rooms across events.
- Setup flow should support:
  1. **CSV upload** for bulk room + people import (e.g., `rooms.csv`, `people.csv`).
  2. **Manual "add one" form** for late additions (a room added mid-event, a person who arrives late).
- All counts (room count, person count) are fully dynamic — never hardcode assumptions about 4, 5, or 20 of anything.

---

## 10. Deployment — DECIDED: local LAN server, no cloud

**There is no AWS in this build.** No Lambda, no RDS, no S3/CloudFront, no API
Gateway, no hosted domain. Earlier drafts proposed an AWS deployment; that was
dropped once it was established that all machines are **at the same venue, on
the same Wi-Fi**.

| Layer | Choice |
|---|---|
| Server | Node + Express, single process, binds `0.0.0.0` so the LAN can reach it |
| Database | SQLite file next to the server, WAL mode |
| Frontend | React + Vite, built to static files and served by the **same** Express process — one port, one thing to start |
| Live sync | 2-second full-board poll (Section 7) |
| Access | Host machine prints its LAN URL on startup (e.g. `http://192.168.1.42:3000`); every other machine opens that URL in a browser |

### How multiple machines share one board

One machine is the host: it runs the server and holds the database file. Every
other machine is **just a browser pointed at the host's LAN address** — it runs
no server and holds no data. One server, one database file, one source of truth.

**Operational caveat, must be respected:** the host machine has to stay awake
and on the network for the whole event. If it sleeps or drops off Wi-Fi, the
board freezes for everyone. Disable sleep on the host before the event starts.

### What was explicitly rejected, and why

**Putting the database file on Google Drive / Dropbox and running a server on
each machine against it.** This does not work and must not be attempted. Cloud
sync clients replicate whole files after the fact and understand nothing about
database locking; a SQLite database in WAL mode is three mutually-consistent
files (`.db`, `.db-wal`, `.db-shm`). Two machines writing produces "conflicted
copy" files, silently lost writes, and corruption — and it fails precisely when
it matters most, with two people assigning people to rooms simultaneously.

Drive **is** fine for moving the database file between machines when only one
machine uses it at a time (take the event home, bring it back). Sequential
handoff is safe; concurrent access is not.

### If a future event ever spans multiple locations

Keep the same local servers but point them at one **hosted** Postgres (Neon,
Supabase, or an RDS instance) — sharing the database over a connection both
machines hold open, which Postgres is built for, rather than over a synced file.
Out of scope for this build; recorded so the option isn't re-derived later.

---

## 11. Authentication — DECIDED: none

**No authentication.** Anyone on the venue Wi-Fi who has the host's LAN URL can
view and edit the board. This is Section 11's option (a) from the original spec,
chosen deliberately and recorded here as an explicit decision — not a default by
omission.

Rationale: the server is only reachable from inside the venue's local network,
never exposed to the internet, and the roster is fresh per event with no
persistent identities to protect. Adding a login would add friction for the
admins running the board without protecting anything an attacker on the venue
Wi-Fi couldn't already reach.

Consequence, accepted: the board has **no per-admin attribution** — there is no
record of *who* dragged, started, or exited any given person. If audit-by-admin
ever becomes a real requirement, that is the trigger to revisit this, and it
would mean individual logins, not a shared password.

---

## 12. Summary of Confirmed Requirements (from spec discussion)

- Rooms and people counts: fully configurable per event.
- Coverage goal: every person visits every room exactly once.
- Session timing: manual start, manual exit (person/admin action via web portal only — no physical device, no external API/sensor).
- Assignment: drag-and-drop is how people enter the Waiting slot — assignment and entry happen manually, but the eligibility/auto-fill logic in Section 4 determines who *should* go next and should be surfaced as a suggestion or one-click fill.
- Waiting slot: capped at 1 per room (not 5 — corrected from the original example, which used "5" loosely).
- Pending: per-room filtered view of the shared roster, not an independently stored list.
- Priority: least-visited person first, tie-break by longest-waiting.
- Data retention: indefinite, until manually deleted.
- Multi-viewer live updates: required, via 2-second full-board polling (Section 7) — **not** WebSockets.
- Deployment: single Node/Express + SQLite server on one host machine, other machines join over the venue LAN by browser (Section 10) — **no cloud, no AWS**.
- Auth: none, by explicit decision (Section 11).

---

## 13. Suggested Build Order (for the executing agent)

1. Scaffold the SQLite schema (Section 6) and run migrations. Enable WAL mode and `PRAGMA foreign_keys = ON`.
2. Build the Express API: event/room/people CRUD, CSV import, visit state transitions with server-side rule enforcement (Sections 3, 4).
3. Add `GET /api/board/:eventId` returning full board state (Section 7), derived live from person state + visit history — never from stored per-room lists.
4. Build frontend board UI: per-room rows (Section 2), color-coded blocks (Section 5), drag-and-drop with client-side + server-side validation (Section 8), polling on a 2s interval.
5. Build event setup screen: CSV upload + manual add form (Section 9).
6. Auth: none — already decided (Section 11). Nothing to implement.
7. Wire up LAN serving (Section 10): Express binds `0.0.0.0`, serves the built frontend as static files from the same port, and prints the host's LAN URL on startup so it can be read off and typed into the second machine.
8. Smoke test with a small config (e.g., 3 rooms, 6 people) before running a full-size event, to confirm the rotation logic and edge cases (Section 4) behave as expected before real use.
9. Rehearse the two-machine setup on the actual venue Wi-Fi before the event — confirm the second machine can reach the host URL, and confirm sleep is disabled on the host.
