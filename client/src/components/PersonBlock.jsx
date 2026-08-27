import { useEffect, useState } from 'react';
import { clock, duration, elapsed, secondsSince } from '../time.js';

/** In-Progress — orange, with a timer counting up from the real start time (§5). */
export function RunningBlock({ visit, onExit, busy }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="block running">
      <div className="who">{visit.name}</div>
      <div className="row">
        <span className="timer">{elapsed(secondsSince(visit.startedAt))}</span>
        <button className="btn sm" onClick={onExit} disabled={busy}>Exit</button>
      </div>
      <div className="when">In since {clock(visit.startedAt)}</div>
    </div>
  );
}

/** Waiting — yellow. Staged in the room, timer not started yet (§3). */
export function WaitingBlock({ visit, onStart, onRemove, busy }) {
  return (
    <div className="block waiting">
      <div className="who">{visit.name}</div>
      <div className="row">
        <button className="btn sm" onClick={onStart} disabled={busy}>Start</button>
        <button className="btn sm ghost" onClick={onRemove} disabled={busy} title="Send back to pending">Remove</button>
      </div>
    </div>
  );
}

/** Done — green, with start, end and total duration (§5). */
export function DoneBlock({ visit, onUndo, busy, match }) {
  return (
    <div className={`block finished${match ? ' match' : ''}`}>
      <div className="who">{visit.name}</div>
      <div className="when num">
        {clock(visit.startedAt)}–{clock(visit.endedAt)} · {duration(visit.durationSeconds)}
      </div>
      <button className="btn sm ghost" onClick={onUndo} disabled={busy} title="Reopen this visit">Undo</button>
    </div>
  );
}
