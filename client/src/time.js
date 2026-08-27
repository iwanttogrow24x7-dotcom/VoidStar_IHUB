/** Wall-clock time as shown on Done blocks, e.g. "1:30 pm". */
export const clock = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Elapsed seconds as mm:ss, or h:mm:ss once it passes an hour. */
export function elapsed(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** Total time a completed visit took, phrased for a glance: "62 min". */
export const duration = (seconds) =>
  seconds >= 60 ? `${Math.round(seconds / 60)} min` : `${seconds}s`;

export const secondsSince = (iso) => (Date.now() - Date.parse(iso)) / 1000;
