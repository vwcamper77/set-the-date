import { loadPoll, sanitizePublicPoll } from '@/lib/polls/access';

const normaliseId = (value) => {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.length) return value[0];
  return null;
};

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const id = normaliseId(req.query?.id);
  if (!id) return res.status(400).json({ error: 'Missing poll id' });

  try {
    const poll = await loadPoll(id);
    if (!poll) return res.status(404).json({ error: 'Poll not found' });
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json({ poll: sanitizePublicPoll(poll) });
  } catch (error) {
    console.error('public poll load failed', error);
    return res.status(500).json({ error: 'Unable to load poll' });
  }
}
