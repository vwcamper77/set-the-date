const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const POLL_ID_PATTERN = /^[a-zA-Z0-9_-]{1,150}$/;

const buckets = new Map();

const isValidEmail = (value) =>
  typeof value === 'string' && value.length <= 254 && EMAIL_PATTERN.test(value.trim());

const isValidPollId = (value) =>
  typeof value === 'string' && POLL_ID_PATTERN.test(value.trim());

const clipString = (value, max) => {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
};

const escapeHtml = (unsafe = '') =>
  String(unsafe)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');

const getClientIp = (req) => {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
};

const rateLimit = (key, { limit = 10, windowMs = 60_000 } = {}) => {
  const now = Date.now();
  const current = buckets.get(key);
  if (!current || now > current.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1 };
  }
  if (current.count >= limit) {
    return { ok: false, retryAfterMs: current.resetAt - now };
  }
  current.count += 1;
  return { ok: true, remaining: limit - current.count };
};

const rejectRateLimited = (res, result) => {
  const retryAfter = Math.max(1, Math.ceil((result.retryAfterMs || 1000) / 1000));
  res.setHeader('Retry-After', String(retryAfter));
  return res.status(429).json({ error: 'Too many requests. Please try again shortly.' });
};

const requirePost = (req, res) => {
  if (req.method === 'POST') return true;
  res.setHeader('Allow', ['POST']);
  res.status(405).json({ error: 'Method Not Allowed' });
  return false;
};

module.exports = {
  isValidEmail,
  isValidPollId,
  clipString,
  escapeHtml,
  getClientIp,
  rateLimit,
  rejectRateLimited,
  requirePost,
};
