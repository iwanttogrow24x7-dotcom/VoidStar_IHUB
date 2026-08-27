import { Router } from 'express';
import { db, newId, now } from '../db.js';
import { buildBoard } from '../rotation.js';
import { ok, route, badRequest, notFound } from '../http.js';

export const events = Router();

const insertEvent = db.prepare(`INSERT INTO events (id, name, status, created_at) VALUES (?, ?, 'active', ?)`);
const listEvents = db.prepare(`
  SELECT e.*,
    (SELECT COUNT(*) FROM rooms  WHERE event_id = e.id) AS room_count,
    (SELECT COUNT(*) FROM people WHERE event_id = e.id) AS person_count
  FROM events e
  ORDER BY e.created_at DESC
`);
const deleteEvent = db.prepare(`DELETE FROM events WHERE id = ?`);

events.get('/', route((_req, res) => ok(res, listEvents.all())));

events.post('/', route((req, res) => {
  const name = String(req.body?.name ?? '').trim();
  if (!name) throw badRequest('Event name is required');
  const event = { id: newId(), name, status: 'active', created_at: now() };
  insertEvent.run(event.id, event.name, event.created_at);
  ok(res, event, 201);
}));

/** The 2-second poll (§7) — full board state, derived live. */
events.get('/:id/board', route((req, res) => {
  const board = buildBoard(req.params.id);
  if (!board) throw notFound('Event not found');
  ok(res, board);
}));

/**
 * Data persists indefinitely; this is the manual delete escape hatch from §6.
 * ON DELETE CASCADE removes the event's rooms, people and visits with it.
 */
events.delete('/:id', route((req, res) => {
  const result = deleteEvent.run(req.params.id);
  if (result.changes === 0) throw notFound('Event not found');
  ok(res, { deleted: true });
}));
