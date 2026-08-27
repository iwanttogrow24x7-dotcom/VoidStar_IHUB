import { Router } from 'express';
import { db, newId, now } from '../db.js';
import { ok, route, badRequest, notFound, conflict } from '../http.js';

export const visits = Router();

// Every mutation below re-validates server-side and runs inside a transaction.
// The client's own eligibility checks (§8) are UX only — these are the rules.

const getPerson = db.prepare(`SELECT * FROM people WHERE id = ?`);
const getRoom = db.prepare(`SELECT * FROM rooms WHERE id = ?`);
const getVisit = db.prepare(`SELECT * FROM visits WHERE id = ?`);
const visitFor = db.prepare(`SELECT * FROM visits WHERE person_id = ? AND room_id = ?`);
const slotInRoom = db.prepare(`SELECT * FROM visits WHERE room_id = ? AND status = ?`);

const insertVisit = db.prepare(`
  INSERT INTO visits (id, person_id, room_id, status, started_at, ended_at, duration_seconds)
  VALUES (?, ?, ?, 'waiting', NULL, NULL, NULL)
`);
const deleteVisit = db.prepare(`DELETE FROM visits WHERE id = ?`);
const startVisit = db.prepare(`UPDATE visits SET status = 'in_progress', started_at = ? WHERE id = ?`);
const finishVisit = db.prepare(`
  UPDATE visits SET status = 'done', ended_at = ?, duration_seconds = ? WHERE id = ?
`);
const reopenVisit = db.prepare(`
  UPDATE visits SET status = 'in_progress', ended_at = NULL, duration_seconds = NULL WHERE id = ?
`);

// The concurrency guard. If two admins assign the same person in the same
// second, exactly one of these UPDATEs reports changes === 1 and the other
// reports 0 — no lost write, no double-booking.
const claimPerson = db.prepare(`
  UPDATE people SET current_visit_id = ? WHERE id = ? AND current_visit_id IS NULL
`);
const releasePerson = db.prepare(`UPDATE people SET current_visit_id = NULL WHERE id = ?`);
const bumpVisitCount = db.prepare(`UPDATE people SET visit_count = visit_count + ? WHERE id = ?`);

/**
 * Backstop for the narrow race between an explicit check and the write that
 * follows it: the database constraints catch what a check-then-act sequence
 * cannot, and we translate them into the same user-facing codes.
 */
function mapConstraint(err) {
  if (!String(err?.code ?? '').startsWith('SQLITE_CONSTRAINT')) return err;
  const m = err.message ?? '';
  if (m.includes('ux_room_in_progress')) return conflict('ROOM_OCCUPIED', 'Another person is already in this room');
  if (m.includes('ux_room_waiting')) return conflict('SLOT_TAKEN', 'This room already has someone waiting');
  if (m.includes('people.current_visit_id')) return conflict('PERSON_BUSY', 'That person is already active in another room');
  if (m.includes('person_id') && m.includes('room_id')) return conflict('ALREADY_VISITED', 'That person has already visited this room');
  return err;
}

const tx = (fn) => (...args) => {
  try {
    return db.transaction(fn)(...args);
  } catch (err) {
    throw mapConstraint(err);
  }
};

const mustBe = (visit, status, message) => {
  if (!visit) throw notFound('Visit not found');
  if (visit.status !== status) throw conflict('INVALID_STATE', message);
};

/** Assign a person into a room's Waiting slot — drag-and-drop, or the Fill button. */
const assign = tx((personId, roomId) => {
  const person = getPerson.get(personId);
  const room = getRoom.get(roomId);
  if (!person) throw notFound('Person not found');
  if (!room) throw notFound('Room not found');
  if (person.event_id !== room.event_id) throw badRequest('Person and room belong to different events');

  if (visitFor.get(personId, roomId)) {
    throw conflict('ALREADY_VISITED', `${person.name} has already visited ${room.name}`);
  }
  if (slotInRoom.get(roomId, 'waiting')) {
    throw conflict('SLOT_TAKEN', `${room.name} already has someone waiting`);
  }

  const id = newId();
  insertVisit.run(id, personId, roomId);
  if (claimPerson.run(id, personId).changes !== 1) {
    throw conflict('PERSON_BUSY', `${person.name} is already active in another room`);
  }
  return getVisit.get(id);
});

/** Waiting → In-Progress. The timer starts here, on an explicit click (§3). */
const start = tx((visitId) => {
  const visit = getVisit.get(visitId);
  mustBe(visit, 'waiting', 'That visit is not waiting to be started');
  if (slotInRoom.get(visit.room_id, 'in_progress')) {
    throw conflict('ROOM_OCCUPIED', 'Someone is already in progress in this room');
  }
  startVisit.run(now(), visitId);
  return getVisit.get(visitId);
});

/** In-Progress → Done. Moves to the end of the room's history with its duration (§3). */
const exit = tx((visitId) => {
  const visit = getVisit.get(visitId);
  mustBe(visit, 'in_progress', 'That visit is not in progress');
  const endedAt = now();
  const seconds = Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(visit.started_at)) / 1000));
  finishVisit.run(endedAt, seconds, visitId);
  releasePerson.run(visit.person_id);
  bumpVisitCount.run(1, visit.person_id);
  return getVisit.get(visitId);
});

/** Correction: pull someone back out of a Waiting slot, before they ever started. */
const unassign = tx((visitId) => {
  const visit = getVisit.get(visitId);
  mustBe(visit, 'waiting', 'Only a waiting person can be removed');
  releasePerson.run(visit.person_id);
  deleteVisit.run(visitId);
  return { removed: true };
});

/**
 * Correction: reopen an accidentally-exited visit. started_at is deliberately
 * left as originally recorded, so the resumed timer reflects real elapsed time
 * in the room rather than restarting from zero.
 */
const undoExit = tx((visitId) => {
  const visit = getVisit.get(visitId);
  mustBe(visit, 'done', 'Only a completed visit can be reopened');
  if (slotInRoom.get(visit.room_id, 'in_progress')) {
    throw conflict('ROOM_OCCUPIED', 'Someone else is in this room now — exit them first');
  }
  reopenVisit.run(visitId);
  if (claimPerson.run(visitId, visit.person_id).changes !== 1) {
    throw conflict('PERSON_BUSY', 'That person is active in another room now');
  }
  bumpVisitCount.run(-1, visit.person_id);
  return getVisit.get(visitId);
});

visits.post('/assign', route((req, res) => {
  const { personId, roomId } = req.body ?? {};
  if (!personId || !roomId) throw badRequest('personId and roomId are required');
  ok(res, assign(personId, roomId), 201);
}));

visits.post('/:id/start', route((req, res) => ok(res, start(req.params.id))));
visits.post('/:id/exit', route((req, res) => ok(res, exit(req.params.id))));
visits.post('/:id/undo-exit', route((req, res) => ok(res, undoExit(req.params.id))));
visits.delete('/:id', route((req, res) => ok(res, unassign(req.params.id))));
