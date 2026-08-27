import { useEffect, useState } from 'react';
import { EventList } from './pages/EventList.jsx';
import { EventSetup } from './pages/EventSetup.jsx';
import { Board } from './pages/Board.jsx';
import { Charts } from './pages/Charts.jsx';

/**
 * Hash routing, so a refresh or a bookmarked board keeps working no matter how
 * the page is being served. Three routes is not enough to warrant a router.
 */
function useHashRoute() {
  const read = () => window.location.hash.replace(/^#/, '') || '/';
  const [path, setPath] = useState(read);

  useEffect(() => {
    const onChange = () => setPath(read());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return [path, (next) => { window.location.hash = next; }];
}

export function App() {
  const [path, navigate] = useHashRoute();

  const board = path.match(/^\/board\/(.+)$/);
  if (board) return <Board eventId={board[1]} navigate={navigate} />;

  const charts = path.match(/^\/charts\/(.+)$/);
  if (charts) return <Charts eventId={charts[1]} navigate={navigate} />;

  const setup = path.match(/^\/setup\/(.+)$/);
  if (setup) return <EventSetup eventId={setup[1]} navigate={navigate} />;

  return <EventList navigate={navigate} />;
}
