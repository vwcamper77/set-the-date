import { serializeFirestoreData } from '@/utils/serializeFirestore';

const PRIVATE_POLL_FIELDS = new Set(['editToken']);

export const sanitizePublicPoll = (poll) => {
  const data = serializeFirestoreData(poll || {}) || {};
  const sanitized = {};
  Object.entries(data).forEach(([key, value]) => {
    if (!PRIVATE_POLL_FIELDS.has(key)) sanitized[key] = value;
  });
  if (!sanitized.selectedDates) {
    sanitized.selectedDates = sanitized.dates || [];
  }
  return sanitized;
};
