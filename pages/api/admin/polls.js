import { db } from '@/lib/firebaseAdmin';
import { verifyRequestFirebaseUser } from '@/lib/apiAuth';
import { isAdminEmail } from '@/lib/adminUsers';
import { deletePollAndVotes } from '@/lib/polls/access';
import { serializeFirestoreData } from '@/utils/serializeFirestore';

const requireAdmin = async (req) => {
  const decoded = await verifyRequestFirebaseUser(req);
  const adminEmail = decoded?.email || '';
  if (!decoded?.email_verified || !isAdminEmail(adminEmail)) {
    const error = new Error('Admin access required');
    error.statusCode = 403;
    throw error;
  }
  return decoded;
};

const voteStats = (votesSnap) => {
  let yesCount = 0;
  let maybeCount = 0;
  let noCount = 0;
  let earliestVoteMs = null;

  votesSnap.forEach((voteDoc) => {
    const voteData = voteDoc.data() || {};
    if (voteData.votes) {
      Object.values(voteData.votes).forEach((response) => {
        const value = String(response || '').toLowerCase();
        if (value === 'yes') yesCount += 1;
        else if (value === 'maybe') maybeCount += 1;
        else if (value === 'no') noCount += 1;
      });
    }
    const voteCreated = voteData.createdAt ?? voteData.updatedAt;
    let voteMs = null;
    if (voteCreated?.toDate) voteMs = voteCreated.toDate().getTime();
    else if (voteCreated?.seconds) voteMs = voteCreated.seconds * 1000;
    else if (typeof voteCreated === 'string') {
      const parsed = Date.parse(voteCreated);
      if (!Number.isNaN(parsed)) voteMs = parsed;
    }
    if (typeof voteMs === 'number' && (earliestVoteMs === null || voteMs < earliestVoteMs)) {
      earliestVoteMs = voteMs;
    }
  });

  return { totalVotes: votesSnap.size, yesVotes: yesCount, maybeVotes: maybeCount, noVotes: noCount, earliestVoteMs };
};

export default async function handler(req, res) {
  try {
    await requireAdmin(req);

    if (req.method === 'GET') {
      const archived = req.query?.archived === '1';
      const snapshot = await db.collection('polls').get();
      const polls = [];
      for (const docSnap of snapshot.docs) {
        const data = docSnap.data() || {};
        if (Boolean(data.archived) !== archived) continue;
        const votesSnap = await docSnap.ref.collection('votes').get();
        polls.push(
          serializeFirestoreData({
            id: docSnap.id,
            ...data,
            ...voteStats(votesSnap),
          })
        );
      }
      return res.status(200).json({ polls });
    }

    if (req.method === 'POST') {
      const pollId = typeof req.body?.pollId === 'string' ? req.body.pollId.trim() : '';
      const action = req.body?.action;
      if (!pollId) return res.status(400).json({ error: 'Missing poll id' });
      const pollRef = db.collection('polls').doc(pollId);
      if (action === 'archive') {
        await pollRef.update({ archived: true });
        return res.status(200).json({ ok: true });
      }
      if (action === 'restore') {
        await pollRef.update({ archived: false });
        return res.status(200).json({ ok: true });
      }
      if (action === 'delete') {
        await deletePollAndVotes(pollId);
        return res.status(200).json({ ok: true });
      }
      return res.status(400).json({ error: 'Unknown action' });
    }

    res.setHeader('Allow', ['GET', 'POST']);
    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (error) {
    const status = error?.statusCode || 500;
    if (status >= 500) console.error('admin polls failed', error);
    return res.status(status).json({ error: error.message || 'Unable to manage polls' });
  }
}
