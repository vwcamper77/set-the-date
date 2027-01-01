import { nanoid } from 'nanoid';
import { db } from '@/lib/firebaseAdmin';
import { clipString, isValidEmail } from '@/lib/requestGuards';

const EVENT_TYPES = new Set(['general', 'meal', 'holiday']);
const PLAN_TYPES = new Set(['free', 'pro', 'venue', 'rental']);

const asIsoDates = (dates) => {
  if (!Array.isArray(dates) || dates.length < 1 || dates.length > 60) {
    const error = new Error('Choose between 1 and 60 dates.');
    error.statusCode = 400;
    throw error;
  }
  return dates.map((value) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      const error = new Error('One of the dates is invalid.');
      error.statusCode = 400;
      throw error;
    }
    return date.toISOString();
  });
};

export const createPollFromRequest = async (body = {}) => {
  const organiserFirstName = clipString(body.organiserFirstName, 80);
  const organiserEmail = clipString(body.organiserEmail, 254).toLowerCase();
  const eventTitle = clipString(body.eventTitle, 120);
  const location = clipString(body.location, 200);
  const organiserNotes = clipString(body.organiserNotes, 2000);
  const eventType = EVENT_TYPES.has(body.eventType) ? body.eventType : 'general';
  const dates = asIsoDates(body.dates);

  if (!organiserFirstName) {
    const error = new Error('Add your name so guests know who is hosting.');
    error.statusCode = 400;
    throw error;
  }
  if (!isValidEmail(organiserEmail)) {
    const error = new Error('Enter a valid organiser email.');
    error.statusCode = 400;
    throw error;
  }
  if (!eventTitle) {
    const error = new Error('Add an event title.');
    error.statusCode = 400;
    throw error;
  }
  if (!location) {
    const error = new Error('Add a location.');
    error.statusCode = 400;
    throw error;
  }

  const deadlineHours = Number(body.deadlineHours);
  const hours = Number.isFinite(deadlineHours) ? Math.min(Math.max(deadlineHours, 1), 24 * 90) : 72;
  const deadline = body.deadline ? new Date(body.deadline) : new Date(Date.now() + hours * 60 * 60 * 1000);
  if (Number.isNaN(deadline.getTime())) {
    const error = new Error('Deadline is invalid.');
    error.statusCode = 400;
    throw error;
  }

  const editToken = nanoid(32);
  const pollRef = db.collection('polls').doc();
  const pollData = {
    organiserFirstName,
    organiserLastName: '',
    organiserEmail,
    organiserPlanType: PLAN_TYPES.has(body.organiserPlanType) ? body.organiserPlanType : 'free',
    organiserUnlocked: Boolean(body.organiserUnlocked),
    eventTitle,
    location,
    organiserNotes,
    dates,
    createdAt: new Date(),
    deadline,
    editToken,
    entrySource: clipString(body.entrySource, 80) || 'unknown',
    eventType,
    eventOptions: body.eventOptions && typeof body.eventOptions === 'object' ? body.eventOptions : null,
    shareStatus: 'not_shared',
    shareCount: 0,
    firstSharedAt: null,
    lastSharedAt: null,
    lastSharePlatform: null,
    shareReminderCount: 0,
    lastShareReminderSentAt: null,
  };

  const optionalStrings = [
    'partnerSlug',
    'partnerVenueName',
    'partnerBookingUrl',
    'featuredEventId',
    'featuredEventTitle',
    'featuredEventDescription',
    'rentalsPropertyId',
    'rentalsPropertySlug',
    'rentalsOwnerId',
    'propertyName',
  ];
  optionalStrings.forEach((key) => {
    const value = clipString(body[key], key === 'featuredEventDescription' ? 2000 : 200);
    if (value) pollData[key] = value;
  });
  if (Array.isArray(body.featuredEventDates)) {
    pollData.featuredEventDates = body.featuredEventDates.slice(0, 60).map(String);
  }

  await pollRef.set(pollData);
  return { pollId: pollRef.id, editToken, pollData };
};
