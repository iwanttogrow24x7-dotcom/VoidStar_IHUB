import { Router } from 'express';
import { db, newId, now } from '../db.js';
import { ok, route, notFound, cleanNames } from '../http.js';

export const setup = Router();

const getEvent = db.prepare(`SELECT id FROM events WHERE id = ?`);
const insertRoom = db.prepare(`
  INSERT OR IGNORE INTO rooms (id, event_id, name, created_at) VALUES (?, ?, ?, ?)
`);
const insertPerson = db.prepare(`
  INSERT OR IGNORE INTO people (id, event_id, name, visit_count, current_visit_id, created_at)
  VALUES (?, ?, ?, 0, NULL, ?)
`);

/**
 * Bulk add, used by both paths in §9: CSV upload (parsed client-side into an
 * array of names) and the manual add-one form. Counts are fully dynamic —
 * nothing here assumes any particular number of rooms or people.
 *
 * Every row in a batch shares one timestamp. Ordering *within* a batch comes
 * from the insert order via rowid (see rotation.js) rather than from a
 * staggered created_at — staggering by index dates the tail of a large batch
 * into the future, so the next batch's rows interleave with it and late
 * arrivals jump the FIFO tie-break (§4).
 *
 * Names already present in this event are skipped, not duplicated.
 */
const bulkAdd = (insert) => db.transaction((eventId, names) => {
  const createdAt = now();
  const added = [];
  for (const name of names) {
    const id = newId();
    if (insert.run(id, eventId, name, createdAt).changes === 1) {
      added.push({ id, name, created_at: createdAt });
    }
  }
  return added;
});

const addRooms = bulkAdd(insertRoom);
const addPeople = bulkAdd(insertPerson);

const handler = (add) => route((req, res) => {
  if (!getEvent.get(req.params.id)) throw notFound('Event not found');
  ok(res, add(req.params.id, cleanNames(req.body?.names)), 201);
});

setup.post('/:id/rooms', handler(addRooms));
setup.post('/:id/people', handler(addPeople));
