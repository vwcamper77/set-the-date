import { db } from '@/lib/firebaseAdmin';
import { isValidPollId } from '@/lib/requestGuards';
import { sanitizePublicPoll } from '@/lib/polls/sanitize';

export { sanitizePublicPoll };

export const loadPoll = async (pollId) => {
  if (!isValidPollId(pollId)) return null;
  const snap = await db.collection('polls').doc(pollId.trim()).get();
  if (!snap.exists) return null;
  return { id: snap.id, ...(snap.data() || {}) };
};

export const tokensMatch = (expected, provided) =>
  typeof expected === 'string' &&
  expected.length > 0 &&
  typeof provided === 'string' &&
  provided.length > 0 &&
  expected === provided;

export const requireOrganiserPoll = async (pollId, editToken) => {
  const poll = await loadPoll(pollId);
  if (!poll) {
    const error = new Error('Poll not found');
    error.statusCode = 404;
    throw error;
  }
  if (!tokensMatch(poll.editToken, editToken)) {
    const error = new Error('Use your organiser management link.');
    error.statusCode = 403;
    throw error;
  }
  return poll;
};

export const deletePollAndVotes = async (pollId) => {
  const pollRef = db.collection('polls').doc(pollId);
  const votes = await pollRef.collection('votes').get();
  const batchSize = 400;
  for (let i = 0; i < votes.docs.length; i += batchSize) {
    const batch = db.batch();
    votes.docs.slice(i, i + batchSize).forEach((docSnap) => batch.delete(docSnap.ref));
    await batch.commit();
  }
  await pollRef.delete();
};
