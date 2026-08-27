# VoidStar · Room Rotation

A live board for running a rotation event: **N rooms × M people, everyone visits every room exactly once**. Rooms run concurrently; you assign, start, and exit people, and the board keeps everyone honest about who has been where.

Built to the specification in [`room-tracker-spec.md`](room-tracker-spec.md).

## Running it at a venue

One laptop is the host — it runs the server and holds the database. Every other machine is **just a browser** pointed at the host.

### Double-click `start.command` (macOS) or `start.bat` (Windows)

That is the whole procedure. Nothing needs to be installed first — **including Node.js**. On first run the launcher fetches whatever is missing, builds the board, opens it in your browser, **and keeps the machine awake for as long as it runs** — the single most common way a live board dies mid-event. Double-clicking it again when it is already running just restarts it cleanly.

**First run needs internet** (roughly 40 MB for Node plus the dependencies). Every run after that works fully offline, which matters if the venue Wi-Fi has no internet — so do one practice run before the event.

Node goes into `.runtime/` **inside this folder**, never into the system: no administrator password, no UAC prompt, nothing else on the machine changes, and deleting the folder removes every trace. If a system Node is already installed, that one is used and nothing is downloaded.

The Windows launcher has not yet been run on a real Windows machine — the application itself is platform-neutral and the macOS one is tested, but if `start.bat` misbehaves, `npm install` then `npm start` in PowerShell always works.

Leave that window open for the whole event. Closing it, or pressing Ctrl-C, stops the board for everyone.

It prints the address to type into the other machines:

```
  VoidStar · Room Rotation
    This machine  : http://localhost:3000
    Other machines: http://192.168.1.42:3000
    Database      : /path/to/data/ihub.db
```

That second address changes with the network, so read it off the screen at the venue rather than reusing an old one.

### Or from a terminal

```bash
npm install     # once
npm start       # builds the board and serves it
```

This route needs Node.js already installed, and does not keep the laptop awake — turn off sleep yourself if you use it.

Everything except the host sleeping is harmless: closing a browser tab, refreshing, even rebooting a viewer laptop. All state lives in `data/ihub.db` on the host. Every viewer polls for the full board every two seconds, so a change on one machine appears on the others within about that.

## Using the board

Create an event, add rooms and people (type them in, or import a CSV with one name per line), then open the board. Each room is one row:

```
Room | In progress (1) | Waiting (1) | Pending | Done →
```

- **Assign** — drag someone from Pending into a room's Waiting slot, or click **Fill** to take the board's suggestion. The suggestion is whoever should go next: fewest rooms visited so far, then longest waiting. It is only ever a recommendation — nothing moves on its own.
- **Start** — begins that room's timer. **Exit** — ends it and files the visit under Done with its duration.
- **Remove** pulls someone back out of Waiting; **Undo** on a Done block reopens a visit you ended by mistake.
- A room showing *"No one is eligible right now"* is normal late in an event: everyone who still needs that room is busy elsewhere. It resolves itself. Drag someone in manually if you need to override.
- **Search** filters the Pending and Done columns by name across every room — useful for "where has Priya been?" on a large roster. It deliberately never touches In-Progress or Waiting, so what is happening right now is always on screen even with a filter typed.

## Charts

**Charts** in the board's top bar opens coverage rings for the event. Every ring is segmented — one partition per unit of work — so you can count what is left rather than estimate it:

- **Whole event** — every session, running room by room, plus a tally of rooms and people who have finished. Past 150 sessions the ring switches to a plain proportion, since the partitions stop being countable.
- **By room** — one ring per room, one segment per person. A full ring means everyone has been through.
- **By person** — one ring per person, one segment per room. A full ring means they have finished the rotation.

Segments sit in roster order, so the same position always means the same room or person, and hovering one names it. Green is done, orange is in a room right now, and the lighter track is not yet — the same colour language as the board.

## Rules the server enforces

These are checked in the database and in the API, not just in the interface, so nothing gets through by racing the board from two machines:

- Nobody visits the same room twice, ever.
- Nobody is in two places at once — one active visit per person across the whole event.
- One In-Progress person and one Waiting person per room, maximum.

If two admins act on the same person at the same moment, exactly one wins and the other sees the reason on the room that refused it.

## Before a real event

```bash
node server/index.js          # in one terminal
node scripts/smoke-test.mjs   # in another
```

This creates a throwaway event, checks every rule above is rejected properly, drives a full 3 × 6 rotation to completion, and deletes itself. Safe to run against a database with real events in it.

Then rehearse the two-machine setup on the actual venue Wi-Fi — confirm the second laptop can reach the printed address.

## Layout

```
start.command    double-click this to run the board (macOS)
start.bat        double-click this to run the board (Windows)
scripts/start.ps1  what start.bat actually runs
server/
  index.js       express app, static serving, LAN address banner
  db.js          SQLite connection, WAL, pragmas
  schema.sql     tables + the constraints that enforce the rules above
  rotation.js    eligibility and board derivation — the core logic
  routes/        events, setup (rooms/people), visits (the state machine)
client/
  public/favicon.svg  the VoidStar mark, copied from the platform's own asset
  src/pages/          EventList, EventSetup, Board, Charts
  src/components/     Brand, Donut, RoomRow, PersonBlock, WaitingSlot, PendingList, DoneStrip
scripts/
  smoke-test.mjs end-to-end verification
data/ihub.db     the whole event — copy it to back it up
```

Development, with hot reload, in two terminals:

```bash
npm run dev:server    # API on :3000
npm run dev:client    # UI on :5173, proxying /api
```

## Notes

- **No authentication.** Anyone on the venue network who has the address can view and edit the board. This is a deliberate choice (spec §11) for a tool that is never exposed to the internet — it also means there is no record of *which* admin made a given change.
- **Don't put `data/ihub.db` on Google Drive or Dropbox** and run a server on two machines against it. Sync clients replicate whole files and understand nothing about database locking; two writers produce conflicted copies and lost writes. Copying the file between machines when only one is using it at a time is fine.
- Events are kept indefinitely. Deleting one from the events list is the only thing that removes data.
