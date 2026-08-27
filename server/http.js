/** Every response on this API is { success: true, data } or { success: false, error, code }. */

export class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** A rejected action the user can understand and recover from — shown inline in the UI (§8). */
export const conflict = (code, message) => new AppError(409, code, message);
export const badRequest = (message) => new AppError(400, 'INVALID_INPUT', message);
export const notFound = (message) => new AppError(404, 'NOT_FOUND', message);

export const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });

/** Wraps a sync route handler so thrown AppErrors become clean JSON. */
export const route = (handler) => (req, res, next) => {
  try {
    handler(req, res, next);
  } catch (err) {
    next(err);
  }
};

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ success: false, error: err.message, code: err.code });
  }
  console.error('[ihub] unhandled error:', err);
  res.status(500).json({ success: false, error: 'Internal server error', code: 'INTERNAL' });
}

/** Trims, drops blanks, de-duplicates (case-insensitively) a list of names. */
export function cleanNames(input) {
  if (!Array.isArray(input)) throw badRequest('names must be an array');
  const seen = new Set();
  const out = [];
  for (const raw of input) {
    const name = String(raw ?? '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  if (out.length === 0) throw badRequest('No usable names provided');
  return out;
}
