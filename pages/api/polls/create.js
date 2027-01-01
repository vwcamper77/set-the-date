import { createPollFromRequest } from '@/lib/polls/createPoll';
import { getClientIp, rateLimit, rejectRateLimited, requirePost } from '@/lib/requestGuards';

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;

  const limited = rateLimit(`poll-create:${getClientIp(req)}`, { limit: 8, windowMs: 10 * 60_000 });
  if (!limited.ok) return rejectRateLimited(res, limited);

  try {
    const { pollId, editToken } = await createPollFromRequest(req.body || {});
    return res.status(200).json({ pollId, editToken });
  } catch (error) {
    const status = error?.statusCode || 500;
    if (status >= 500) console.error('poll create failed', error);
    return res.status(status).json({ error: error.message || 'Unable to create poll.' });
  }
}
