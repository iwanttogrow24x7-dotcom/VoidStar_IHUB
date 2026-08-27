/**
 * Every response is { success, data } or { success, error, code }. This unwraps
 * the envelope and throws the rejection reason so callers can show it inline.
 */
export class ApiError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('Lost connection to the board', 'OFFLINE');
  }
  const json = await res.json().catch(() => null);
  if (!json?.success) {
    throw new ApiError(json?.error ?? 'Something went wrong', json?.code ?? 'UNKNOWN');
  }
  return json.data;
}

export const api = {
  listEvents: () => request('GET', '/api/events'),
  createEvent: (name) => request('POST', '/api/events', { name }),
  deleteEvent: (id) => request('DELETE', `/api/events/${id}`),
  board: (id) => request('GET', `/api/events/${id}/board`),
  addRooms: (id, names) => request('POST', `/api/events/${id}/rooms`, { names }),
  addPeople: (id, names) => request('POST', `/api/events/${id}/people`, { names }),
  assign: (personId, roomId) => request('POST', '/api/visits/assign', { personId, roomId }),
  start: (visitId) => request('POST', `/api/visits/${visitId}/start`),
  exit: (visitId) => request('POST', `/api/visits/${visitId}/exit`),
  undoExit: (visitId) => request('POST', `/api/visits/${visitId}/undo-exit`),
  unassign: (visitId) => request('DELETE', `/api/visits/${visitId}`),
};
