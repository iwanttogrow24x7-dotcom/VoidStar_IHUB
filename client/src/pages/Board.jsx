import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { RoomRow } from '../components/RoomRow.jsx';
import { Brand } from '../components/Brand.jsx';

const POLL_MS = 2000;
const STALE_MS = 6000;

/**
 * The live board. Every connected machine polls the full board state every two
 * seconds (§7) — no diffs, so two viewers cannot drift apart.
 */
export function Board({ eventId, navigate }) {
  const [board, setBoard] = useState(null);
  const [fatal, setFatal] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [reject, setReject] = useState(null);
  const [busy, setBusy] = useState(0);
  const [lastSync, setLastSync] = useState(Date.now());
  const [dragPersonId, setDragPersonId] = useState(null);
  const [search, setSearch] = useState('');

  // Polling pauses while a drag is in flight or a mutation is in progress: a
  // refresh landing mid-drag would yank the board out from under the cursor.
  // This is a counter, not a flag — a drop starts an assignment before dragend
  // fires, and two overlapping mutations would otherwise un-pause each other.
  const pauses = useRef(0);
  const pause = () => { pauses.current += 1; };
  const resume = () => { pauses.current = Math.max(0, pauses.current - 1); };

  const refresh = useCallback(async () => {
    try {
      setBoard(await api.board(eventId));
      setLastSync(Date.now());
      setLoadError(null);
      setFatal(null);
    } catch (err) {
      if (err.code === 'NOT_FOUND') setFatal('This event no longer exists.');
      else setLoadError(err.message);
    }
  }, [eventId]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    const id = setInterval(() => { if (pauses.current === 0) refresh(); }, POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  // Re-render once a second purely so the "last synced" staleness warning stays
  // honest when the server goes away.
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const roomOfVisit = useCallback(
    (visitId) => board?.rooms.find((r) =>
      r.inProgress?.visitId === visitId ||
      r.waiting?.visitId === visitId ||
      r.done.some((d) => d.visitId === visitId))?.id ?? null,
    [board],
  );

  /** Runs a mutation, shows any rejection inline on the affected room (§8). */
  const run = useCallback(async (roomId, fn) => {
    pause();
    setBusy((n) => n + 1);
    setReject(null);
    try {
      await fn();
    } catch (err) {
      setReject({ roomId, message: err.message });
      setTimeout(() => setReject((r) => (r?.roomId === roomId ? null : r)), 4000);
    } finally {
      resume();
      setBusy((n) => n - 1);
      await refresh();
    }
  }, [refresh]);

  const actions = useMemo(() => ({
    // Every control is disabled while a mutation is in flight. Without this, a
    // double-clicked Exit sends a second request that comes back rejected, and
    // the admin sees a red error for an action that actually worked.
    busy: busy > 0,
    assign: (personId, roomId) => run(roomId, () => api.assign(personId, roomId)),
    start: (visitId) => run(roomOfVisit(visitId), () => api.start(visitId)),
    exit: (visitId) => run(roomOfVisit(visitId), () => api.exit(visitId)),
    unassign: (visitId) => run(roomOfVisit(visitId), () => api.unassign(visitId)),
    undoExit: (visitId) => run(roomOfVisit(visitId), () => api.undoExit(visitId)),
  }), [run, roomOfVisit, busy]);

  const drag = useMemo(() => ({
    personId: dragPersonId,
    begin: (id) => { pause(); setDragPersonId(id); },
    end: () => { resume(); setDragPersonId(null); },
  }), [dragPersonId]);

  if (fatal) {
    return (
      <div className="page">
        <div className="banner">{fatal}</div>
        <button className="btn" onClick={() => navigate('/')}>Back to events</button>
      </div>
    );
  }

  // A first load that never succeeds must say so. Otherwise an admin who typed
  // the wrong LAN address, or opened the board before the host was running,
  // sits watching "Loading…" with nothing to act on.
  if (!board) {
    if (loadError) {
      return (
        <div className="page">
          <div className="banner">Can’t reach the board — {loadError}</div>
          <p className="sub">
            Check that the host laptop is awake, running the server, and on the same Wi-Fi,
            then try again.
          </p>
          <button className="btn primary" onClick={refresh}>Try again</button>
        </div>
      );
    }
    return <div className="empty-state">Loading the board…</div>;
  }

  const { stats } = board;
  const pct = stats.totalSessions ? (stats.completed / stats.totalSessions) * 100 : 0;
  const stale = Date.now() - lastSync > STALE_MS;

  return (
    <div className="app">
      <div className="topbar">
        <Brand />
        <span className="divider" />
        <button className="btn ghost sm" onClick={() => navigate('/')}>← Events</button>
        <h1>{board.event.name}</h1>

        <div className="progress">
          <div className="meter"><i style={{ width: `${pct}%` }} /></div>
          <span className="count num">
            {stats.completed}/{stats.totalSessions} sessions
          </span>
        </div>

        <div className="spacer" />

        {/* Search covers Pending and Done only — In-Progress and Waiting always
            stay on screen, because what is happening right now must never be
            hidden behind a filter someone forgot they typed. */}
        <div className={`search${search ? ' on' : ''}`}>
          <input
            type="search"
            value={search}
            placeholder="Search pending and done"
            aria-label="Search pending and done"
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button className="clear" onClick={() => setSearch('')} title="Clear search">×</button>
          )}
        </div>

        <span className={`live${stale ? ' stale' : ''}`}>
          <span className="dot" />
          {stale ? 'Reconnecting…' : 'Live'}
        </span>
        <button className="btn ghost sm" onClick={() => navigate(`/charts/${eventId}`)}>
          Charts
        </button>
        <button className="btn ghost sm" onClick={() => navigate(`/setup/${eventId}`)}>
          Add rooms or people
        </button>
      </div>

      {board.rooms.length === 0 ? (
        <div className="empty-state">
          No rooms yet.<br />
          <button className="btn primary" style={{ marginTop: 14 }} onClick={() => navigate(`/setup/${eventId}`)}>
            Add rooms and people
          </button>
        </div>
      ) : (
        <div className="board">
          {board.rooms.map((room) => (
            <RoomRow
              key={room.id}
              room={room}
              drag={drag}
              actions={actions}
              reject={reject?.roomId === room.id ? reject.message : null}
              query={search.trim().toLowerCase()}
            />
          ))}
        </div>
      )}
    </div>
  );
}
