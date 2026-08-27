import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Brand } from '../components/Brand.jsx';
import { Donut, DonutCard } from '../components/Donut.jsx';

const POLL_MS = 5000;

// Beyond this many sessions the overall ring stops being countable and the
// partitions turn into noise, so it falls back to a plain two-part ring.
const MAX_PARTITIONS = 150;

const stateOf = (isDone, isActive) => (isDone ? 'done' : isActive ? 'active' : 'pending');

/**
 * Coverage charts. Every ring answers the same question — how much of this
 * entity's rotation is finished — at three levels: the whole event, each room,
 * and each person.
 */
export function Charts({ eventId, navigate }) {
  const [board, setBoard] = useState(null);
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    try {
      setBoard(await api.board(eventId));
      setError(null);
    } catch (err) {
      if (err.code === 'NOT_FOUND') navigate('/');
      else setError(err.message);
    }
  }, [eventId, navigate]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const id = setInterval(refresh, POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  if (!board) {
    return (
      <div className="page">
        {error
          ? <>
              <div className="banner">Can’t load the charts — {error}</div>
              <button className="btn primary" onClick={refresh}>Try again</button>
            </>
          : <div className="empty-state">Loading…</div>}
      </div>
    );
  }

  const { rooms, people, stats } = board;

  // Room ring: one partition per person, in roster order.
  const roomSegments = (room) => {
    const doneIds = new Set(room.done.map((d) => d.personId));
    const activeId = room.inProgress?.personId;
    return people.map((p) => ({
      key: p.id,
      label: `${p.name} — ${doneIds.has(p.id) ? 'done' : p.id === activeId ? 'in this room now' : 'not yet'}`,
      state: stateOf(doneIds.has(p.id), p.id === activeId),
    }));
  };

  // Person ring: one partition per room, in room order.
  const personSegments = (person) => {
    const doneIds = new Set(person.doneRoomIds);
    return rooms.map((room) => ({
      key: room.id,
      label: `${room.name} — ${doneIds.has(room.id) ? 'done' : room.id === person.activeRoomId ? 'in there now' : 'not yet'}`,
      state: stateOf(doneIds.has(room.id), room.id === person.activeRoomId),
    }));
  };

  // Overall ring: every session in the event, grouped room by room, so a
  // lagging room shows up as an unfilled block rather than being averaged away.
  const overallSegments = [];
  if (stats.totalSessions <= MAX_PARTITIONS) {
    for (const room of rooms) {
      for (const seg of roomSegments(room)) {
        overallSegments.push({ ...seg, key: `${room.id}:${seg.key}`, label: `${room.name} · ${seg.label}` });
      }
    }
  } else {
    // Past this size the partitions are thinner than a pixel and countability
    // is already lost, so draw two weighted arcs instead of thousands of paths.
    overallSegments.push(
      {
        key: 'done',
        state: 'done',
        weight: stats.completed,
        label: `${stats.completed} sessions complete`,
      },
      {
        key: 'pending',
        state: 'pending',
        weight: stats.remaining,
        label: `${stats.remaining} sessions remaining`,
      },
    );
  }

  const overallPct = stats.totalSessions
    ? Math.round((stats.completed / stats.totalSessions) * 100) : 0;

  return (
    <div className="app">
      <div className="topbar">
        <Brand />
        <span className="divider" />
        <button className="btn ghost sm" onClick={() => navigate(`/board/${eventId}`)}>← Board</button>
        <h1>{board.event.name}</h1>
        <div className="spacer" />
        <Legend />
      </div>

      {rooms.length === 0 || people.length === 0 ? (
        <div className="empty-state">
          Add rooms and people first — there is nothing to chart yet.
        </div>
      ) : (
        <div className="charts">
          <section className="chart-section">
            <h2 className="section-title">Whole event</h2>
            <p className="section-note">
              Every session in the event — {rooms.length} rooms × {people.length} people.
              {stats.totalSessions <= MAX_PARTITIONS
                ? ' Segments run room by room, in board order.'
                : ' Too many sessions to show one segment each, so this ring is a straight proportion — the per-room and per-person rings below are still segmented.'}
            </p>
            <div className="overall">
              <Donut segments={overallSegments} size={240} thickness={26}>
                <span className="donut-pct num lg">{overallPct}%</span>
                <span className="donut-frac num">{stats.completed}/{stats.totalSessions}</span>
                <span className="donut-cap">sessions done</span>
              </Donut>
              <dl className="tally">
                <div><dt>Completed</dt><dd className="num">{stats.completed}</dd></div>
                <div><dt>Remaining</dt><dd className="num">{stats.remaining}</dd></div>
                <div>
                  <dt>Rooms finished</dt>
                  <dd className="num">
                    {rooms.filter((r) => r.done.length === people.length).length}/{rooms.length}
                  </dd>
                </div>
                <div>
                  <dt>People finished</dt>
                  <dd className="num">
                    {people.filter((p) => p.visit_count === rooms.length).length}/{people.length}
                  </dd>
                </div>
              </dl>
            </div>
          </section>

          <section className="chart-section">
            <h2 className="section-title">By room</h2>
            <p className="section-note">
              One segment per person. A full ring means everyone has been through that room.
            </p>
            <div className="donut-grid">
              {rooms.map((room) => (
                <DonutCard
                  key={room.id}
                  title={room.name}
                  subtitle={`${room.done.length} of ${people.length} people`}
                  segments={roomSegments(room)}
                />
              ))}
            </div>
          </section>

          <section className="chart-section">
            <h2 className="section-title">By person</h2>
            <p className="section-note">
              One segment per room. A full ring means that person has finished the rotation.
            </p>
            <div className="donut-grid">
              {people.map((person) => (
                <DonutCard
                  key={person.id}
                  title={person.name}
                  subtitle={`${person.visit_count} of ${rooms.length} rooms`}
                  segments={personSegments(person)}
                />
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

/** Always present — the three states are never carried by colour alone. */
function Legend() {
  return (
    <ul className="legend">
      <li><span className="swatch seg-done-bg" />Done</li>
      <li><span className="swatch seg-active-bg" />In progress</li>
      <li><span className="swatch seg-pending-bg" />Not yet</li>
    </ul>
  );
}
