import { WaitingBlock } from './PersonBlock.jsx';

/**
 * The Waiting slot — one person, never more (§2). When empty it shows the
 * board's recommendation (§4) as an outline chip with a Fill button: the
 * suggestion is surfaced, never acted on. Nothing moves without a click.
 */
export function WaitingSlot({ room, actions }) {
  if (room.waiting) {
    return (
      <WaitingBlock
        visit={room.waiting}
        onStart={() => actions.start(room.waiting.visitId)}
        onRemove={() => actions.unassign(room.waiting.visitId)}
        busy={actions.busy}
      />
    );
  }

  if (room.suggestion) {
    return (
      <div className="suggestion">
        <span className="who">{room.suggestion.name}</span>
        <button
          className="btn sm"
          disabled={actions.busy}
          onClick={() => actions.assign(room.suggestion.id, room.id)}
        >
          Fill
        </button>
      </div>
    );
  }

  // Expected late in a rotation: everyone who still needs this room is busy
  // elsewhere. It resolves itself as other rooms free people up (§4).
  return <div className="empty-slot">No one is eligible for this room right now</div>;
}
