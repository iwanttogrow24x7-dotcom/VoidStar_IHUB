import express from 'express';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { dbFile } from './db.js';
import { events } from './routes/events.js';
import { setup } from './routes/setup.js';
import { visits } from './routes/visits.js';
import { errorHandler } from './http.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(dir, 'public');
const PORT = Number(process.env.PORT ?? 3000);

const app = express();
app.use(express.json({ limit: '1mb' }));

app.use('/api/events', events);
app.use('/api/events', setup);
app.use('/api/visits', visits);
app.get('/api/health', (_req, res) => res.json({ success: true, data: { ok: true } }));

// Anything else under /api must still answer in the envelope — otherwise
// Express's HTML 404 reaches the client as a generic "something went wrong"
// and a typo'd route looks identical to a real failure.
app.use('/api', (_req, res) =>
  res.status(404).json({ success: false, error: 'No such endpoint', code: 'NOT_FOUND' }));

// The built client, served by this same process — one port, one thing to start.
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
  // SPA fallback: any non-API path renders the app so client-side routes work
  // on a hard refresh.
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(publicDir, 'index.html')));
} else {
  app.get('/', (_req, res) =>
    res.status(503).send('Client not built yet — run <code>npm run build</code>, or use <code>npm run dev:client</code> for development.'));
}

app.use(errorHandler);

/** First non-internal IPv4 address — the one to type into the other machine. */
function lanAddress() {
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family === 'IPv4' && !a.internal) return a.address;
    }
  }
  return null;
}

app.listen(PORT, '0.0.0.0', () => {
  const lan = lanAddress();
  console.log('');
  console.log('  VoidStar · Room Rotation');
  console.log(`    This machine  : http://localhost:${PORT}`);
  console.log(`    Other machines: ${lan ? `http://${lan}:${PORT}` : '(no LAN address found — check Wi-Fi)'}`);
  console.log(`    Database      : ${dbFile}`);
  console.log('');
  console.log('  Keep this laptop awake and on Wi-Fi for the whole event.');
  console.log('');
});
