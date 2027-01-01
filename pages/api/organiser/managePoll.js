import { db } from '@/lib/firebaseAdmin';
import { deletePollAndVotes, requireOrganiserPoll, sanitizePublicPoll } from '@/lib/polls/access';
import { serializeFirestoreData } from '@/utils/serializeFirestore';
import { clipString, requirePost } from '@/lib/requestGuards';

const ALLOWED_UPDATE_FIELDS = new Set([
  'eventTitle',
  'location',
  'dates',
  'eventType',
  'eventOptions',
  'deadline',
  'organiserNotes',
]);

export default async function handler(req, res) {
  if (!requirePost(req, res)) return;

  const pollId = clipString(req.body?.pollId, 150);
  const editToken = clipString(req.body?.editToken, 80);
  const action = clipString(req.body?.action, 40);

  try {
    const poll = await requireOrganiserPoll(pollId, editToken);
    const pollRef = db.collection('polls').doc(poll.id);

    if (action === 'get') {
      const votesSnap = await pollRef.collection('votes').get();
      const votes = votesSnap.docs.map((docSnap) =>
        serializeFirestoreData({ id: docSnap.id, ...docSnap.data() })
      );
      return res.status(200).json({
        poll: serializeFirestoreData({ ...sanitizePublicPoll(poll), id: poll.id }),
        votes,
      });
    }

    if (action === 'update') {
      const updates = {};
      const incoming = req.body?.updates && typeof req.body.updates === 'object' ? req.body.updates : {};
      Object.entries(incoming).forEach(([key, value]) => {
        if (!ALLOWED_UPDATE_FIELDS.has(key)) return;
        if (key === 'deadline' && value) {
          const date = new Date(value);
          if (!Number.isNaN(date.getTime())) updates.deadline = date;
          return;
        }
        updates[key] = value;
      });
      if (!Object.keys(updates).length) {
        return res.status(400).json({ error: 'No valid fields to update.' });
      }
      await pollRef.update(updates);
      return res.status(200).json({ ok: true });
    }

    if (action === 'delete') {
      await deletePollAndVotes(poll.id);
      return res.status(200).json({ ok: true });
    }

    if (action === 'deleteVote') {
      const voteId = clipString(req.body?.voteId, 254);
      if (!voteId) return res.status(400).json({ error: 'Missing vote id.' });
      await pollRef.collection('votes').doc(voteId).delete();
      return res.status(200).json({ ok: true });
    }

    if (action === 'updateVote') {
      const voteId = clipString(req.body?.voteId, 254);
      const votes = req.body?.votes;
      if (!voteId || !votes || typeof votes !== 'object') {
        return res.status(400).json({ error: 'Missing vote update.' });
      }
      await pollRef.collection('votes').doc(voteId).set({ votes }, { merge: true });
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Unknown action.' });
  } catch (error) {
    const status = error?.statusCode || 500;
    if (status >= 500) console.error('organiser managePoll failed', error);
    return res.status(status).json({ error: error.message || 'Unable to update poll.' });
  }
}
