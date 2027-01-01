import { db } from '@/lib/firebaseAdmin';
import { requireOrganiserPoll } from '@/lib/polls/access';
import { clipString, escapeHtml } from '@/lib/requestGuards';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  const pollId = clipString(req.body?.pollId, 150);
  const editToken = clipString(req.body?.editToken, 80);
  if (!pollId || !editToken) {
    return res.status(400).json({ message: 'Missing required fields' });
  }

  try {
    const poll = await requireOrganiserPoll(pollId, editToken);
    const votesSnap = await db.collection('polls').doc(poll.id).collection('votes').get();
    const eventTitle = escapeHtml(poll.eventTitle || 'your event');
    const html = `
    <div style="text-align:center;">
      <img src="https://plan.setthedate.app/images/email-logo.png" width="200" />
    </div>
    <p>Hi there,</p>
    <p>The event <strong>${eventTitle}</strong> has been cancelled by the organiser.</p>
    <p>No further action is needed.</p>
    <p>– Set The Date Team<br/>Founder, Set The Date</p>
  `;

    for (const voteDoc of votesSnap.docs) {
      const email = voteDoc.data()?.email;
      if (!email) continue;
      await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': process.env.BREVO_API_KEY,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sender: { name: 'Set The Date Team', email: 'hello@setthedate.app' },
          replyTo: { name: 'Set The Date Team', email: 'hello@setthedate.app' },
          to: [{ email }],
          subject: `❌ "${poll.eventTitle || 'your event'}" has been cancelled`,
          htmlContent: html,
        }),
      });
    }

    res.status(200).json({ message: 'Attendees notified of cancellation' });
  } catch (err) {
    const status = err?.statusCode || 500;
    console.error('❌ Error notifying attendees of cancellation:', err);
    res.status(status).json({ message: err.message || 'Failed to send emails' });
  }
}
