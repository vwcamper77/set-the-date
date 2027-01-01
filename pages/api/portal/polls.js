import { db } from '@/lib/firebaseAdmin';
import { verifyRequestFirebaseUser } from '@/lib/apiAuth';
import { serializeFirestoreData } from '@/utils/serializeFirestore';
import { sanitizePublicPoll } from '@/lib/polls/access';

const MAX_POLLS = 25;

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  try {
    const user = await verifyRequestFirebaseUser(req);
    const portalType = req.query?.type === 'venue' ? 'venue' : 'pro';
    const polls = [];

    if (portalType === 'venue') {
      const emailLower = (user.email || '').trim().toLowerCase();
      const venueSnap = emailLower
        ? await db.collection('partners').where('contactEmail', '==', emailLower).limit(5).get()
        : { docs: [] };
      const slugs = venueSnap.docs.map((docSnap) => docSnap.id);
      for (const slug of slugs) {
        const snapshot = await db.collection('polls').where('partnerSlug', '==', slug).limit(5).get();
        snapshot.forEach((docSnap) => {
          polls.push({
            id: docSnap.id,
            ...sanitizePublicPoll(docSnap.data()),
            organiserEmail: docSnap.data()?.organiserEmail || '',
            partnerSlug: slug,
          });
        });
      }
    } else {
      const emails = Array.from(
        new Set([user.email, user.email?.toLowerCase()].filter(Boolean))
      );
      if (emails.length) {
        const snapshot = await db
          .collection('polls')
          .where('organiserEmail', 'in', emails.slice(0, 10))
          .limit(MAX_POLLS)
          .get();
        snapshot.forEach((docSnap) => {
          const data = docSnap.data() || {};
          polls.push({
            id: docSnap.id,
            ...sanitizePublicPoll(data),
            organiserEmail: data.organiserEmail || '',
            editToken: data.editToken || '',
          });
        });
      }
    }

    const count = polls.length;
    return res.status(200).json({
      polls: polls.map((poll) => serializeFirestoreData(poll)),
      count,
    });
  } catch (error) {
    const status = error?.statusCode || 500;
    if (status >= 500) console.error('portal polls failed', error);
    return res.status(status).json({ error: error.message || 'Unable to load polls' });
  }
}
