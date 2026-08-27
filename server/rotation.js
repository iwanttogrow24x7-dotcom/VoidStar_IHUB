import { db } from './db.js';

// The rotation core. Both functions are pure reads — nothing here mutates.
//
// The one rule that governs this file: per-room Waiting / Pending / Done lists
// are NEVER stored (spec §6). They are always derived from the shared source of
// truth (people.current_visit_id + the visits table), because independently
// stored per-room lists drift out of sync with each other.

/**
 * The eligible pending pool for one room, spec §4:
 *   - has NOT already visited this room, AND
 *   - is currently idle (no active visit anywhere in the event).
 * Ordered by fewest rooms visited first, then longest-waiting (FIFO).
 *
 * rowid breaks the tie inside a batch: everyone imported in one CSV shares a
 * created_at, and rowid preserves the order they appeared in the file.
 */
const eligibleStmt = db.prepare(`
  SELECT p.id, p.name, p.visit_count
  FROM people p
  WHERE p.event_id = ?
    AND p.current_visit_id IS NULL
    AND p.id NOT IN (SELECT person_id FROM visits WHERE room_id = ?)
  ORDER BY p.visit_count ASC, p.created_at ASC, p.rowid ASC
`);

export function eligibleFor(eventId, roomId) {
  return eligibleStmt.all(eventId, roomId);
}

const eventStmt = db.prepare(`SELECT * FROM events WHERE id = ?`);
const roomsStmt = db.prepare(`
  SELECT * FROM rooms WHERE event_id = ? ORDER BY created_at ASC, rowid ASC
`);
const peopleStmt = db.prepare(`
  SELECT id, name, visit_count, current_visit_id
  FROM people WHERE event_id = ? ORDER BY created_at ASC, rowid ASC
`);

// Done history is ordered oldest-first so the client can append rightwards
// (§2: "Done: append-only history →").
const visitsStmt = db.prepare(`
  SELECT v.*, p.name AS person_name, r.name AS room_name
  FROM visits v
  JOIN people p ON p.id = v.person_id
  JOIN rooms  r ON r.id = v.room_id
  WHERE r.event_id = ?
  ORDER BY v.ended_at ASC
`);

const asBlock = (v) => ({
  visitId: v.id,
  personId: v.person_id,
  name: v.person_name,
  startedAt: v.started_at,
  endedAt: v.ended_at,
  durationSeconds: v.duration_seconds,
});

/**
 * The full board state returned to every polling client. Deliberately the whole
 * board rather than a diff (§7) — no client ever accumulates state from
 * incremental messages, so viewers cannot drift apart.
 */
export function buildBoard(eventId) {
  const event = eventStmt.get(eventId);
  if (!event) return null;

  const rooms = roomsStmt.all(eventId);
  const people = peopleStmt.all(eventId);
  const visits = visitsStmt.all(eventId);

  const byRoom = new Map(rooms.map((r) => [r.id, { inProgress: null, waiting: null, done: [] }]));
  // Mirror of the same visits keyed by person, so a person's coverage can be
  // reported per room rather than as a bare count — the charts page needs to
  // say *which* rooms someone still owes, not just how many.
  const byPerson = new Map(people.map((p) => [p.id, { doneRoomIds: [], activeRoomId: null }]));
  let completed = 0;

  for (const v of visits) {
    const slot = byRoom.get(v.room_id);
    const person = byPerson.get(v.person_id);
    if (!slot) continue;
    if (v.status === 'in_progress') {
      slot.inProgress = asBlock(v);
      if (person) person.activeRoomId = v.room_id;
    } else if (v.status === 'waiting') {
      slot.waiting = asBlock(v);
    } else {
      slot.done.push(asBlock(v));
      if (person) person.doneRoomIds.push(v.room_id);
      completed += 1;
    }
  }

  const roomState = rooms.map((r) => {
    const slot = byRoom.get(r.id);
    const pending = eligibleFor(eventId, r.id);
    return {
      id: r.id,
      name: r.name,
      inProgress: slot.inProgress,
      waiting: slot.waiting,
      // §4: who SHOULD go next. Surfaced as a suggestion only — nothing is
      // assigned until a human clicks Fill or drags someone in.
      suggestion: slot.waiting ? null : (pending[0] ?? null),
      pending,
      done: slot.done,
    };
  });

  const totalSessions = rooms.length * people.length;

  return {
    event,
    rooms: roomState,
    people: people.map((p) => ({ ...p, ...byPerson.get(p.id) })),
    stats: { totalSessions, completed, remaining: totalSessions - completed },
  };
}
