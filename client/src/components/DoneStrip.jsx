import { useEffect, useRef } from 'react';
import { DoneBlock } from './PersonBlock.jsx';

/**
 * Append-only history, oldest on the left (§2). It auto-scrolls to the newest
 * entry so the most recent completion is what you see without dragging the
 * strip yourself.
 */
export function DoneStrip({ visits, onUndo, busy, query }) {
  const ref = useRef(null);
  const atEnd = useRef(true);
  const shown = query ? visits.filter((v) => v.name.toLowerCase().includes(query)) : visits;
  const count = shown.length;

  // Follow the newest entry only if the strip is already at the end. Someone
  // who has scrolled back to check an earlier visit keeps their place instead
  // of being yanked to the right by the next completion in that room.
  useEffect(() => {
    const el = ref.current;
    if (el && atEnd.current) el.scrollLeft = el.scrollWidth;
  }, [count]);

  return (
    <div
      className="done-strip"
      ref={ref}
      onScroll={(e) => {
        const el = e.currentTarget;
        atEnd.current = el.scrollWidth - el.scrollLeft - el.clientWidth < 24;
      }}
    >
      {count === 0 && (
        query
          ? <span className="no-match">No completed match for “{query}”</span>
          : <span className="none">Nothing completed yet</span>
      )}
      {shown.map((visit) => (
        <DoneBlock
          key={visit.visitId}
          visit={visit}
          onUndo={() => onUndo(visit.visitId)}
          busy={busy}
          match={Boolean(query)}
        />
      ))}
    </div>
  );
}
