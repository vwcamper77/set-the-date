import { db } from '@/lib/firebaseAdmin';
import { requireOrganiserPoll } from '@/lib/polls/access';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  const { pollId, finalDate, finalMeal, editToken, organiserName, eventTitle, location } = req.body;

  if (!pollId || !finalDate || !editToken) {
    return res.status(400).json({ message: 'Missing pollId, finalDate or organiser token' });
  }

  try {
    const poll = await requireOrganiserPoll(pollId, editToken);
    await db.collection('polls').doc(poll.id).update({
      finalDate,
      ...(finalMeal ? { finalMeal } : {}),
      finalisedAt: new Date(),
    });

    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || req.headers.origin;
    const dateObj = new Date(finalDate);
    const formattedDate = Number.isNaN(dateObj.getTime())
      ? finalDate
      : dateObj.toISOString().split('T')[0];

    const notifyRes = await fetch(`${baseUrl}/api/notifyAttendees`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        pollId,
        editToken,
        organiser: organiserName || poll.organiserFirstName,
        eventTitle: eventTitle || poll.eventTitle,
        location: location || poll.location,
        message: `📅 The event "${eventTitle || poll.eventTitle}" has been scheduled for ${formattedDate}. It's locked in. See who’s coming and get ready!`,
      }),
    });

    if (!notifyRes.ok) {
      const errorText = await notifyRes.text();
      console.error('Notify attendees failed:', errorText);
    }

    return res.status(200).json({ message: 'Final date saved and attendees notified' });
  } catch (err) {
    const status = err?.statusCode || 500;
    console.error('Error finalising poll:', err);
    return res.status(status).json({ message: err.message || 'Internal Server Error' });
  }
}
