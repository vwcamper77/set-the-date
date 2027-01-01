import { loadPoll } from '@/lib/polls/access';
import {
  clipString,
  escapeHtml,
  getClientIp,
  rateLimit,
  rejectRateLimited,
} from '@/lib/requestGuards';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }

  const limited = rateLimit(`notify-vote:${getClientIp(req)}`, { limit: 20, windowMs: 10 * 60_000 });
  if (!limited.ok) return rejectRateLimited(res, limited);

  const pollId = clipString(req.body?.pollId, 150);
  const voterName = clipString(req.body?.voterName, 80);
  const message = clipString(req.body?.message, 1000);

  if (!pollId || !voterName) {
    return res.status(400).json({ message: 'Missing fields' });
  }

  const poll = await loadPoll(pollId);
  if (!poll?.organiserEmail) {
    return res.status(404).json({ message: 'Poll not found' });
  }

  const html = `
    <div style="text-align:center;">
      <img src="https://plan.setthedate.app/images/email-logo.png" width="200" style="border-radius: 16px;" />
    </div>
    <p>Hey ${escapeHtml(poll.organiserFirstName || 'there')},</p>
    <p><strong>${escapeHtml(voterName)}</strong> just voted on your event: <strong>${escapeHtml(poll.eventTitle || 'your event')}</strong>.</p>
    ${message ? `<p>They said: <em>"${escapeHtml(message)}"</em></p>` : ''}
    <p>You can see the latest results here:</p>
    <p><a href="https://plan.setthedate.app/results/${poll.id}" style="font-size: 18px;">View Results</a></p>
    <p>Warm wishes,<br/>Set The Date Team</p>
  `;

  try {
    await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': process.env.BREVO_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: 'Team at Set The Date', email: 'hello@setthedate.app' },
        replyTo: { name: 'Set The Date Team', email: 'hello@setthedate.app' },
        to: [{ email: poll.organiserEmail }],
        subject: `📥 ${voterName} just voted on "${poll.eventTitle || 'your event'}"`,
        htmlContent: html,
      }),
    });

    res.status(200).json({ message: 'Organiser notified' });
  } catch (err) {
    console.error('❌ Failed to send organiser email:', err);
    res.status(500).json({ message: 'Failed to send email' });
  }
}
