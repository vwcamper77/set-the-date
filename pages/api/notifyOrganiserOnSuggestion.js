import { loadPoll } from '@/lib/polls/access';
import {
  clipString,
  escapeHtml,
  getClientIp,
  isValidEmail,
  rateLimit,
  rejectRateLimited,
} from '@/lib/requestGuards';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Only POST requests allowed' });
  }

  const limited = rateLimit(`notify-suggestion:${getClientIp(req)}`, { limit: 10, windowMs: 10 * 60_000 });
  if (!limited.ok) return rejectRateLimited(res, limited);

  const pollId = clipString(req.body?.pollId, 150);
  const message = clipString(req.body?.message, 2000);
  const senderName = clipString(req.body?.senderName, 80);
  const senderEmail = clipString(req.body?.senderEmail, 254);

  if (!pollId || !senderName || !isValidEmail(senderEmail) || !message) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  const poll = await loadPoll(pollId);
  if (!poll?.organiserEmail || !poll.editToken) {
    return res.status(404).json({ error: 'Poll not found' });
  }

  const html = `
    <div style="text-align:center;">
      <img src="https://plan.setthedate.app/images/email-logo.png" width="200" />
    </div>
    <p>Hi ${escapeHtml(poll.organiserFirstName || 'there')},</p>
    <p><strong>${escapeHtml(senderName)}</strong> sent you a suggestion about <strong>${escapeHtml(poll.eventTitle || 'your event')}</strong>:</p>
    <blockquote style="border-left: 4px solid #ccc; padding-left: 10px; margin: 10px 0;">${escapeHtml(message)}</blockquote>
    <p>You can make changes to your event here:</p>
    <p><a href="https://plan.setthedate.app/edit/${poll.id}?token=${encodeURIComponent(poll.editToken)}" style="font-size: 18px;">Edit Event</a></p>
    <p>Warm wishes,<br/>Team, Set The Date</p>
  `;

  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: 'Team at Set The Date', email: 'hello@setthedate.app' },
        replyTo: { name: 'Set The Date Team', email: 'hello@setthedate.app' },
        to: [{ email: poll.organiserEmail }],
        subject: `💡 ${senderName} has a suggestion for "${poll.eventTitle || 'your event'}"`,
        htmlContent: html,
      }),
    });

    if (!response.ok) {
      const error = await response.text();
      console.error('❌ Failed to send suggestion email:', error);
      return res.status(500).json({ error: 'Failed to send suggestion' });
    }

    return res.status(200).json({ message: 'Suggestion sent successfully' });
  } catch (err) {
    console.error('Error sending suggestion:', err);
    return res.status(500).json({ error: 'Failed to send suggestion' });
  }
}
