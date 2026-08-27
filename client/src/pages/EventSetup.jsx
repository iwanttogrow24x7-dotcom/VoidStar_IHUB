import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Brand } from '../components/Brand.jsx';

const HEADERS = new Set(['name', 'names', 'room', 'rooms', 'person', 'people', 'participant']);

/** Splits one CSV line on commas, respecting double-quoted fields. */
function splitLine(line) {
  const out = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') { field += '"'; i += 1; }
      else quoted = !quoted;
    } else if (c === ',' && !quoted) {
      out.push(field);
      field = '';
    } else {
      field += c;
    }
  }
  out.push(field);
  return out.map((s) => s.trim());
}

/**
 * Names from typed input or a CSV file. A multi-line file is one name per line
 * and only the first column is read, so a spreadsheet export with extra columns
 * still works and a quoted "Doe, John" stays one person. A single line is
 * treated as a comma-separated list, which is how people type several at once.
 * A leading header row is dropped rather than imported as a participant.
 */
export function parseNames(text) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];

  const names = lines.length === 1
    ? splitLine(lines[0])
    : lines.map((line) => splitLine(line)[0]);

  const cleaned = names.map((s) => s.trim()).filter(Boolean);
  if (cleaned.length > 1 && HEADERS.has(cleaned[0].toLowerCase())) cleaned.shift();
  return cleaned;
}

function Roster({ title, hint, items, onAdd, placeholder }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState(null);
  const fileRef = useRef(null);

  const submit = async (names) => {
    if (names.length === 0) return;
    try {
      setError(null);
      await onAdd(names);
      setValue('');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="card">
      <h3>{title}</h3>
      <p className="hint">{hint}</p>

      <form className="field" onSubmit={(e) => { e.preventDefault(); submit(parseNames(value)); }}>
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
        />
        <button className="btn" type="submit" disabled={!value.trim()}>Add</button>
        <button className="btn ghost" type="button" onClick={() => fileRef.current?.click()}>
          Import CSV
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => submit(parseNames(String(reader.result)));
            reader.readAsText(file);
            e.target.value = '';
          }}
        />
      </form>

      {error && <div className="banner">{error}</div>}

      <div className="roster">
        {items.map((item) => <span key={item.id} className="chip">{item.name}</span>)}
      </div>
    </div>
  );
}

/**
 * Event setup (§9). Both paths stay available for the whole event, so a room
 * added mid-event or a person who arrives late is a normal action, not a
 * special case.
 */
export function EventSetup({ eventId, navigate }) {
  const [board, setBoard] = useState(null);
  const [loadError, setLoadError] = useState(null);

  // Only a genuinely missing event sends you back to the list. A network blip
  // mid-import must not silently bounce you out of setup.
  const refresh = () => api.board(eventId).then(
    (data) => { setBoard(data); setLoadError(null); },
    (err) => (err.code === 'NOT_FOUND' ? navigate('/') : setLoadError(err.message)),
  );
  useEffect(() => { refresh(); }, [eventId]);

  if (!board) {
    if (loadError) {
      return (
        <div className="page">
          <div className="banner">Can’t load this event — {loadError}</div>
          <button className="btn primary" onClick={refresh}>Try again</button>
        </div>
      );
    }
    return <div className="empty-state">Loading…</div>;
  }

  const rooms = board.rooms;
  const people = board.people;
  const ready = rooms.length > 0 && people.length > 0;

  return (
    <div className="page">
      <div className="brand-lockup"><Brand /></div>
      <span className="label">Set up</span>
      <h2>{board.event.name}</h2>
      {loadError && <div className="banner">{loadError}</div>}

      <p className="sub">
        Add every room and every person taking part. {rooms.length} rooms × {people.length} people
        {' '}= <strong>{rooms.length * people.length} sessions</strong> to get through.
        You can come back and add more once the event is running.
      </p>

      <Roster
        title="Rooms"
        hint="Type a name and press Add, or import a CSV with one room per line."
        placeholder="Room 1"
        items={rooms}
        onAdd={(names) => api.addRooms(eventId, names).then(refresh)}
      />

      <Roster
        title="People"
        hint="Type a name and press Add, or import a CSV with one person per line."
        placeholder="Person 1"
        items={people}
        onAdd={(names) => api.addPeople(eventId, names).then(refresh)}
      />

      <button className="btn primary" disabled={!ready} onClick={() => navigate(`/board/${eventId}`)}>
        {ready ? 'Open the board' : 'Add at least one room and one person'}
      </button>
    </div>
  );
}
