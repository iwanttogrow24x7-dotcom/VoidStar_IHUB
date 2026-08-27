/**
 * This room's eligible pending pool — computed server-side on every poll, never
 * stored (§6). Chips are the drag source; the Waiting slot is the only valid
 * drop target.
 *
 * The order is the priority order (fewest rooms visited, then longest waiting),
 * so leftmost is always who should go next — no badge needed to say so.
 */
export function PendingList({ people, drag, query }) {
  if (people.length === 0) {
    return <div className="empty-slot">Everyone eligible has been through</div>;
  }

  // Search filters this column; the In-Progress and Waiting slots are never
  // filtered, so what is happening right now is always on screen.
  const shown = query ? people.filter((p) => p.name.toLowerCase().includes(query)) : people;
  if (shown.length === 0) {
    return <div className="no-match">No pending match for “{query}”</div>;
  }

  return (
    <div className="pending">
      {shown.map((person) => (
        <span
          key={person.id}
          className={`chip${drag.personId === person.id ? ' dragging' : ''}${query ? ' match' : ''}`}
          draggable
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', person.id);
            drag.begin(person.id);
          }}
          onDragEnd={drag.end}
          title={`${person.name} — ${person.visit_count} ${person.visit_count === 1 ? 'room' : 'rooms'} visited so far`}
        >
          {person.name}
        </span>
      ))}
    </div>
  );
}
