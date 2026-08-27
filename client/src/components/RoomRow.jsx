import { useState } from 'react';
import { RunningBlock } from './PersonBlock.jsx';
import { WaitingSlot } from './WaitingSlot.jsx';
import { PendingList } from './PendingList.jsx';
import { DoneStrip } from './DoneStrip.jsx';

/**
 * One room, laid out exactly as §2 specifies:
 *   Room | In-Progress (1) | Waiting (1) | Pending (filtered) | Done (history →)
 */
export function RoomRow({ room, drag, actions, reject, query }) {
  const [over, setOver] = useState(false);

  // Client-side eligibility, for instant feedback while dragging. This is UX
  // only — the server re-validates every assignment regardless (§8).
  const canDrop =
    drag.personId !== null && !room.waiting && room.pending.some((p) => p.id === drag.personId);

  const zoneClass = [
    'zone',
    drag.personId !== null && (canDrop ? 'droppable' : 'blocked'),
    over && canDrop && 'dropping',
  ].filter(Boolean).join(' ');

  return (
    <div className={`room${room.inProgress ? ' is-running' : ''}`}>
      <div className="rail">
        <div className="name">{room.name}</div>
        <div className="meta">{room.done.length} through · {room.pending.length} eligible</div>
      </div>

      <div className="zone">
        <span className="label">In progress</span>
        {room.inProgress
          ? <RunningBlock
              visit={room.inProgress}
              onExit={() => actions.exit(room.inProgress.visitId)}
              busy={actions.busy}
            />
          : <div className="empty-slot">Room is free</div>}
      </div>

      <div
        className={zoneClass}
        onDragOver={(e) => { if (canDrop) { e.preventDefault(); setOver(true); } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const personId = e.dataTransfer.getData('text/plain');
          if (personId) actions.assign(personId, room.id);
        }}
      >
        <span className="label">Waiting</span>
        <WaitingSlot room={room} actions={actions} />
      </div>

      <div className="zone">
        <span className="label">Pending</span>
        <PendingList people={room.pending} drag={drag} query={query} />
      </div>

      <div className="zone">
        <span className="label">Done</span>
        <DoneStrip visits={room.done} onUndo={actions.undoExit} busy={actions.busy} query={query} />
      </div>

      {reject && <div className="reject">{reject}</div>}
    </div>
  );
}
