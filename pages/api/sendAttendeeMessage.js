import { db } from '@/lib/firebaseAdmin';
import { requireOrganiserPoll } from '@/lib/polls/access';
import { clipString, escapeHtml } from '@/lib/requestGuards';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const pollId = clipString(req.body?.pollId, 150);
  const editToken = clipString(req.body?.editToken, 80);
  const message = clipString(req.body?.message, 2000);

  if (!pollId || !editToken || !message) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  try {
    const poll = await requireOrganiserPoll(pollId, editToken);
    const votesSnap = await db.collection('polls').doc(poll.id).collection('votes').get();
    const attendees = votesSnap.docs.map((docSnap) => docSnap.data()).filter((vote) => vote.email);
    const organiserName = escapeHtml(poll.organiserFirstName || 'The organiser');
    const eventTitle = escapeHtml(poll.eventTitle || 'your event');
    const safeMessage = escapeHtml(message);

    const htmlContent = `
      <div style="text-align:center;">
        <img src="https://plan.setthedate.app/images/setthedate-logo.png" width="200" />
      </div>
      <p>Hi there,</p>
      <p><strong>${organiserName}</strong> has sent you a message about the event: <strong>${eventTitle}</strong></p>
      <blockquote style="border-left: 4px solid #ccc; padding-left: 10px; margin: 10px 0;">${safeMessage}</blockquote>
      <p><a href="https://plan.setthedate.app/poll/${poll.id}" style="font-size: 18px;">View or Update Your Availability</a></p>
      <p>Warm wishes,<br/>Set the Date Team, Set The Date</p>
    `;

    await Promise.allSettled(attendees.map(async (attendee) => {
      const response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'Team at Set The Date', email: 'hello@setthedate.app' },
          replyTo: { name: 'Set The Date Team', email: 'hello@setthedate.app' },
          to: [{ email: attendee.email }],
          subject: `📣 Update from ${poll.organiserFirstName || 'the organiser'} about "${poll.eventTitle || 'your event'}"`,
          htmlContent,
        }),
      });
      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Brevo error: ${errorText}`);
      }
    }));

    return res.status(200).json({ message: 'Message broadcast complete' });
  } catch (err) {
    const status = err?.statusCode || 500;
    console.error('Error sending broadcast:', err);
    return res.status(status).json({ error: err.message || 'Failed to send message' });
  }
}
