// pages/api/createTestPoll.js
import { db } from '@/lib/firebaseAdmin';
import { nanoid } from 'nanoid';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method Not Allowed' });
  }
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ message: 'Unauthorized' });
  }

  const { 
    hoursUntilDeadline = 12, // Default: 12 hours from now
    voteCount = 1, // Default: only organizer voted
    organiserEmail = 'test@example.com'
  } = req.body;

  try {
    // Generate IDs
    const pollId = nanoid(16);
    const editToken = nanoid(32);
    
    // Calculate deadline
    const now = new Date();
    const deadline = new Date(now.getTime() + (hoursUntilDeadline * 60 * 60 * 1000));
    
    // Create poll data
    const pollData = {
      pollId,
      editToken,
      organiserEmail,
      organiserFirstName: 'Test User',
      eventTitle: `Test Event - Closing in ${hoursUntilDeadline}h`,
      location: 'Test Location',
      description: 'This is a test poll for the closing soon reminder',
      createdAt: serverTimestamp(),
      deadline: deadline,
      pollType: 'date_time',
      options: [],
      
      // Reminder tracking fields
      closingSoonReminderSent: false,
      postDeadlineReminderSent: false,
      lowVotesReminderCount: 0,
      shareStatus: 'not_shared',
      shareCount: 0,
      firstSharedAt: null,
      lastSharedAt: null,
      lastSharePlatform: null,
      shareReminderCount: 0,
      lastShareReminderSentAt: null,
      
      // Not finalized
      finalDate: null,
    };

    // Create the poll
    await db.collection('polls').doc(pollId).set(pollData);
    
    await db.collection('polls').doc(pollId).collection('votes').doc('organizer@example.com').set({
      email: organiserEmail,
      name: 'Test User',
      availability: {},
      createdAt: new Date()
    });
    
    for (let i = 1; i < voteCount; i++) {
      await db.collection('polls').doc(pollId).collection('votes').doc(`voter${i}@example.com`).set({
        email: `voter${i}@example.com`,
        name: `Test Voter ${i}`,
        availability: {},
        createdAt: new Date()
      });
    }

    res.status(200).json({ 
      message: '✅ Test poll created successfully',
      pollId,
      editToken,
      deadline: deadline.toISOString(),
      hoursUntilDeadline,
      voteCount,
      viewUrl: `https://plan.setthedate.app/results/${pollId}`,
      editUrl: `https://plan.setthedate.app/edit/${pollId}?token=${editToken}`
    });
  } catch (err) {
    console.error('❌ Error creating test poll:', err);
    res.status(500).json({ message: 'Failed to create test poll', error: err.message });
  }
}
