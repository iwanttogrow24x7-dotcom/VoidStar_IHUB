/**
 * End-to-end smoke test — run this before a real event.
 *
 *   node server/index.js            # in one terminal
 *   node scripts/smoke-test.mjs     # in another
 *
 * Part 1 checks that every hard rule from spec §3-§4 is rejected server-side.
 * Part 2 drives a full 3 rooms × 6 people rotation to completion and asserts
 * the coverage guarantee: every person visits every room exactly once.
 *
 * It creates its own throwaway event and deletes it at the end, so it is safe
 * to run against the same database an event lives in.
 */

const BASE = process.env.BASE ?? 'http://localhost:3000';

let passed = 0;
let failed = 0;

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  return { status: res.status, ...json };
}

function check(label, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  ok   ${label}`);
  } else {
    failed += 1;
    console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

/** Asserts a mutation was rejected with a specific code. */
async function expectConflict(label, code, call) {
  const r = await call();
  check(label, r.status === 409 && r.code === code, `got ${r.status} ${r.code ?? ''} ${r.error ?? ''}`);
}

const board = (eventId) => api('GET', `/api/events/${eventId}/board`).then((r) => r.data);

async function main() {
  console.log(`\nRoom Rotation Tracker — smoke test against ${BASE}\n`);

  const health = await api('GET', '/api/health');
  if (!health.success) {
    console.error('Server not reachable. Start it with: node server/index.js');
    process.exit(1);
  }

  const event = (await api('POST', '/api/events', { name: `Smoke test ${new Date().toISOString()}` })).data;
  const rooms = (await api('POST', `/api/events/${event.id}/rooms`, { names: ['Room 1', 'Room 2', 'Room 3'] })).data;
  const people = (await api('POST', `/api/events/${event.id}/people`, {
    names: ['Person 1', 'Person 2', 'Person 3', 'Person 4', 'Person 5', 'Person 6'],
  })).data;

  console.log(`Part 1 — hard rules (${rooms.length} rooms, ${people.length} people)`);

  // Baseline: suggestion is the first idle, least-visited person.
  const fresh = await board(event.id);
  check('empty board suggests the first eligible person',
    fresh.rooms[0].suggestion?.id === people[0].id);
  check('pending excludes nobody on a fresh board', fresh.rooms[0].pending.length === 6);
  check('stats report N×M total sessions', fresh.stats.totalSessions === 18 && fresh.stats.remaining === 18);

  const v1 = (await api('POST', '/api/visits/assign', { personId: people[0].id, roomId: rooms[0].id })).data;
  check('assign puts a person in Waiting', v1.status === 'waiting');

  await expectConflict('same person cannot be assigned to a second room', 'PERSON_BUSY',
    () => api('POST', '/api/visits/assign', { personId: people[0].id, roomId: rooms[1].id }));

  await expectConflict('a room cannot hold two Waiting people', 'SLOT_TAKEN',
    () => api('POST', '/api/visits/assign', { personId: people[1].id, roomId: rooms[0].id }));

  const afterAssign = await board(event.id);
  check('an assigned person disappears from every room\'s pending list',
    afterAssign.rooms.every((r) => !r.pending.some((p) => p.id === people[0].id)));
  check('a filled Waiting slot offers no suggestion', afterAssign.rooms[0].suggestion === null);

  await api('POST', `/api/visits/${v1.id}/start`);
  const started = (await board(event.id)).rooms[0];
  check('start moves Waiting → In-Progress', started.inProgress?.personId === people[0].id && started.waiting === null);

  // Room now has an In-Progress person; a second person may wait, but not start.
  const v2 = (await api('POST', '/api/visits/assign', { personId: people[1].id, roomId: rooms[0].id })).data;
  await expectConflict('a room cannot hold two In-Progress people', 'ROOM_OCCUPIED',
    () => api('POST', `/api/visits/${v2.id}/start`));

  await api('POST', `/api/visits/${v1.id}/exit`);
  const exited = await board(event.id);
  check('exit appends to the room\'s Done history with a duration',
    exited.rooms[0].done.length === 1 && exited.rooms[0].done[0].durationSeconds !== null);
  check('exit increments visit_count',
    exited.people.find((p) => p.id === people[0].id).visit_count === 1);

  await expectConflict('a person can never revisit a room', 'ALREADY_VISITED',
    () => api('POST', '/api/visits/assign', { personId: people[0].id, roomId: rooms[0].id }));

  // Corrections.
  await api('POST', `/api/visits/${v1.id}/undo-exit`);
  const reopened = await board(event.id);
  check('undo-exit returns the visit to In-Progress',
    reopened.rooms[0].inProgress?.visitId === v1.id && reopened.rooms[0].done.length === 0);
  check('undo-exit restores visit_count',
    reopened.people.find((p) => p.id === people[0].id).visit_count === 0);

  await api('POST', `/api/visits/${v1.id}/exit`);

  const v3 = (await api('POST', '/api/visits/assign', { personId: people[2].id, roomId: rooms[1].id })).data;
  await api('DELETE', `/api/visits/${v3.id}`);
  const unassigned = await board(event.id);
  check('un-assign returns the person to Pending',
    unassigned.rooms[1].waiting === null &&
    unassigned.rooms[1].pending.some((p) => p.id === people[2].id));

  await expectConflict('cannot exit someone who has not started', 'INVALID_STATE',
    () => api('POST', `/api/visits/${v2.id}/exit`));

  // Part 2 — roster imports, on their own throwaway event.
  console.log('\nPart 2 — roster imports');

  const ev2 = (await api('POST', '/api/events', { name: 'Smoke test — roster' })).data;
  await api('POST', `/api/events/${ev2.id}/rooms`, { names: ['R1'] });

  const first = Array.from({ length: 60 }, (_, i) => `Early ${i + 1}`);
  await api('POST', `/api/events/${ev2.id}/people`, { names: first });
  await api('POST', `/api/events/${ev2.id}/people`, { names: ['Late arrival'] });

  const roster = await board(ev2.id);
  const order = roster.rooms[0].pending.map((p) => p.name);
  check('a late arrival queues behind everyone imported before them',
    order[order.length - 1] === 'Late arrival',
    `landed at position ${order.indexOf('Late arrival') + 1} of ${order.length}`);
  check('CSV order is preserved within a batch', order[0] === 'Early 1' && order[59] === 'Early 60');

  await api('POST', `/api/events/${ev2.id}/people`, { names: ['Early 1', 'EARLY 2'] });
  const reimported = await board(ev2.id);
  check('re-importing a roster does not duplicate anyone', reimported.people.length === 61,
    `roster is now ${reimported.people.length}`);

  const bogus = await api('GET', '/api/nope');
  check('an unknown API path answers in the JSON envelope',
    bogus.status === 404 && bogus.success === false && bogus.code === 'NOT_FOUND');

  await api('DELETE', `/api/events/${ev2.id}`);

  // Part 3 — drive the rotation to completion using only the suggestions.
  console.log('\nPart 3 — full rotation to completion');

  let guard = 0;
  let sawEmptySlot = false;

  for (;;) {
    if (guard++ > 500) { check('rotation completes without looping forever', false); break; }
    const b = await board(event.id);
    if (b.stats.remaining === 0) break;

    let acted = false;

    // Exit anyone in progress, then start anyone waiting, then fill empty slots
    // from the suggestion — the same three actions an admin performs.
    for (const room of b.rooms) {
      if (room.inProgress) { await api('POST', `/api/visits/${room.inProgress.visitId}/exit`); acted = true; }
    }
    for (const room of (await board(event.id)).rooms) {
      if (room.waiting && !room.inProgress) { await api('POST', `/api/visits/${room.waiting.visitId}/start`); acted = true; }
    }
    for (const room of (await board(event.id)).rooms) {
      if (room.waiting) continue;
      if (room.suggestion) {
        await api('POST', '/api/visits/assign', { personId: room.suggestion.id, roomId: room.id });
        acted = true;
      } else if (room.pending.length === 0) {
        // §4 tail-end case: nobody is eligible right now. Expected, not an error.
        sawEmptySlot = true;
      }
    }

    if (!acted) { check('rotation always has a legal move available', false, 'deadlocked'); break; }
  }

  const done = await board(event.id);
  check('every session completes (N×M)', done.stats.completed === 18 && done.stats.remaining === 0,
    `completed ${done.stats.completed}/18`);
  check('every person visited every room exactly once',
    done.people.every((p) => p.visit_count === 3),
    done.people.map((p) => `${p.name}:${p.visit_count}`).join(' '));
  check('every room recorded exactly one visit per person',
    done.rooms.every((r) => r.done.length === 6 && new Set(r.done.map((d) => d.personId)).size === 6));
  check('nobody is left holding an active visit',
    done.people.every((p) => p.current_visit_id === null));
  check('the tail-end "no eligible person" state was reached and handled', sawEmptySlot);

  await api('DELETE', `/api/events/${event.id}`);
  const gone = await api('GET', `/api/events/${event.id}/board`);
  check('event delete removes the event', gone.status === 404);

  console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'} — ${passed} passed, ${failed} failed\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
