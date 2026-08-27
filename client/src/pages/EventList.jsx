import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Brand, Mark } from '../components/Brand.jsx';

/** Events are kept indefinitely; deleting one is the only way data goes away (§6). */
export function EventList({ navigate }) {
  const [events, setEvents] = useState(null);
  const [name, setName] = useState('');
  const [error, setError] = useState(null);

  const refresh = () => api.listEvents().then(setEvents).catch((e) => setError(e.message));
  useEffect(() => { refresh(); }, []);

  const create = async (e) => {
    e.preventDefault();
    try {
      const event = await api.createEvent(name.trim());
      navigate(`/setup/${event.id}`);
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (event) => {
    if (!confirm(`Delete "${event.name}" and everything in it? This cannot be undone.`)) return;
    try {
      setError(null);
      await api.deleteEvent(event.id);
    } catch (err) {
      setError(`Could not delete "${event.name}" — ${err.message}`);
    }
    refresh();
  };

  return (
    <div className="page">
      <div className="brand-lockup"><Brand /></div>
      <h2>Events</h2>
      <p className="sub">
        Each event has its own rooms and its own people. Everyone visits every room exactly once.
      </p>

      {error && <div className="banner">{error}</div>}

      <div className="card">
        <h3>Start an event</h3>
        <p className="hint">Name it something you will recognise later — the date usually works.</p>
        <form className="field" onSubmit={create}>
          <input
            type="text"
            value={name}
            placeholder="Friday rotation"
            onChange={(e) => setName(e.target.value)}
          />
          <button className="btn primary" type="submit" disabled={!name.trim()}>Create</button>
        </form>
      </div>

      {events?.length === 0 && <div className="empty-state">No events yet. Create one above.</div>}

      {events?.map((event) => (
        <div className="event-row" key={event.id}>
          <div>
            <div className="name">{event.name}</div>
            <div className="meta num">
              {event.room_count} rooms · {event.person_count} people
            </div>
          </div>
          <div className="spacer" />
          <button className="btn ghost sm" onClick={() => navigate(`/setup/${event.id}`)}>Set up</button>
          <button className="btn sm" onClick={() => navigate(`/board/${event.id}`)}>Open board</button>
          <button className="btn ghost sm danger" onClick={() => remove(event)}>Delete</button>
        </div>
      ))}

      <div className="brand-footer">
        <span className="brand-mark"><Mark size={13} /></span>
        A VoidStar tool · voidstar.in
      </div>
    </div>
  );
}
