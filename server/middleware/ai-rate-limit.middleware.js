const requests = new Map();
const WINDOW_MS = 60 * 1000;
const MAX_REQUESTS = 30;

const aiRateLimit = (req, res, next) => {
  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const state = requests.get(key);
  if (!state || now >= state.resetAt) {
    requests.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return next();
  }
  if (state.count >= MAX_REQUESTS) {
    res.set('Retry-After', String(Math.ceil((state.resetAt - now) / 1000)));
    return res.status(429).json({ message: 'Too many AI requests. Please try again shortly.' });
  }
  state.count += 1;
  return next();
};

setInterval(() => {
  const now = Date.now();
  for (const [key, state] of requests) if (now >= state.resetAt) requests.delete(key);
}, WINDOW_MS).unref();

module.exports = { aiRateLimit };
