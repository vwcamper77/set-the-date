import { FieldValue, db } from '@/lib/firebaseAdmin';
import { loadPoll } from '@/lib/polls/access';
import { clipString, getClientIp, rateLimit, rejectRateLimited, requirePost } from '@/lib/requestGuards';

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;

  const limited = rateLimit(`poll-share:${getClientIp(req)}`, { limit: 30, windowMs: 10 * 60_000 });
  if (!limited.ok) return rejectRateLimited(res, limited);

  const pollId = clipString(req.body?.pollId, 150);
  const platform = clipString(req.body?.platform, 40) || 'unknown';
  const poll = await loadPoll(pollId);
  if (!poll) return res.status(404).json({ error: 'Poll not found' });

  const updates = {
    shareStatus: 'shared',
    shareCount: FieldValue.increment(1),
    lastSharedAt: FieldValue.serverTimestamp(),
    lastSharePlatform: platform,
  };
  if (!poll.firstSharedAt) updates.firstSharedAt = FieldValue.serverTimestamp();

  await db.collection('polls').doc(poll.id).update(updates);
  return res.status(200).json({ ok: true });
}
