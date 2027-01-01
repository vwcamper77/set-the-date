import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { DayPicker } from 'react-day-picker';
import 'react-day-picker/dist/style.css';
import {
  format,
  eachDayOfInterval,
  differenceInCalendarDays,
  startOfMonth,
  isSameMonth,
} from 'date-fns';
import {
  collection,
  doc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { logEventIfAvailable } from '@/lib/logEventIfAvailable';
import { HOLIDAY_DURATION_OPTIONS } from '@/utils/eventOptions';
import { getTripWindow, getTripAvailability, getTripAvailabilityMessage, clampTripRange } from '@/lib/tripDates.mjs';
import useCalendarToday from '@/lib/useCalendarToday';

const durationFallback = HOLIDAY_DURATION_OPTIONS[3]?.value || '5_nights';
const DEFAULT_FLEX_PADDING_DAYS = 2;
const DEFAULT_MIN_TRIP_DAYS = 1;

const toTitleCase = (str = '') =>
  str
    .toLowerCase()
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

const buildDaysBetween = (from, to) =>
  eachDayOfInterval({ start: from, end: to }).map((day) => day.getTime());

const pluralise = (value, singular) => (value === 1 ? singular : `${singular}s`);

const durationToNights = (value) => {
  if (!value) return null;
  if (value.endsWith('_nights')) {
    const parsed = parseInt(value.split('_')[0], 10);
    return Number.isFinite(parsed) ? parsed : null;
  }
  switch (value) {
    case '1_week':
      return 7;
    case '10_nights':
      return 10;
    case '2_weeks':
      return 14;
    case 'unlimited':
      return null;
    default:
      return null;
  }
};

const getRangeLength = (start, end) => {
  if (!start || !end) {
    return { days: 0, nights: 0 };
  }
  const days = Math.max(0, differenceInCalendarDays(end, start) + 1);
  return {
    days,
    nights: days > 0 ? days - 1 : 0,
  };
};

export default function TripVotingForm({ poll, pollId, organiser, eventTitle, onSubmitted }) {
  const router = useRouter();
  const today = useCalendarToday();
  const availableWindow = useMemo(() => getTripAvailability(poll, today), [poll, today]);
  const [currentRange, setCurrentRange] = useState({ from: undefined, to: undefined });
  const [savedRanges, setSavedRanges] = useState([]);
  const [preferredDuration, setPreferredDuration] = useState(durationFallback);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState('');
  const [rangeFeedback, setRangeFeedback] = useState(null);

  const handleSeeWhoIsGoing = () => {
    if (!pollId) return;
    logEventIfAvailable('see_whos_going_clicked', {
      pollId,
      eventTitle: eventTitle || poll?.eventTitle || '',
    });
    router.push(`/trip-results/${pollId}`);
  };

  // Minimum trip length comes only from organiser settings (hard minimum).
  const minTripDays = useMemo(() => {
    const fromPoll =
      Number(poll?.eventOptions?.minTripDays ?? poll?.eventOptions?.minDays);
    if (Number.isFinite(fromPoll) && fromPoll > 0) return fromPoll;
    return DEFAULT_MIN_TRIP_DAYS;
  }, [poll?.eventOptions?.minTripDays, poll?.eventOptions?.minDays]);

  const flexPaddingDays = useMemo(() => {
    const raw = poll?.eventOptions?.flexiblePaddingDays;
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
      return Math.min(raw, 14);
    }
    return DEFAULT_FLEX_PADDING_DAYS;
  }, [poll?.eventOptions?.flexiblePaddingDays]);

  const proposedDurationLabel = useMemo(() => {
    const proposed = poll?.eventOptions?.proposedDuration;
    if (!proposed) return '';
    const match = HOLIDAY_DURATION_OPTIONS.find((option) => option.value === proposed);
    return match?.label || '';
  }, [poll?.eventOptions?.proposedDuration]);

  const idealTripDays = useMemo(() => {
    const nightsFromDuration = durationToNights(poll?.eventOptions?.proposedDuration);
    if (!Number.isFinite(nightsFromDuration) || nightsFromDuration < 0) return null;
    return nightsFromDuration + 1;
  }, [poll?.eventOptions?.proposedDuration]);

  const proposedDurationNote = useMemo(() => {
    const proposed = poll?.eventOptions?.proposedDuration;
    if (!proposed) return '';
    if (proposed === 'unlimited') {
      return 'Organiser is flexible on trip length.';
    }
    if (proposedDurationLabel) {
      if (Number.isFinite(idealTripDays)) {
        return `Organiser suggests ${proposedDurationLabel} (~${idealTripDays} ${pluralise(
          idealTripDays,
          'day',
        )}). Add any window that works for you.`;
      }
      return `Organiser suggests ${proposedDurationLabel}. Add any window that works for you.`;
    }
    if (Number.isFinite(idealTripDays)) {
      return `Organiser suggests around ${idealTripDays} ${pluralise(
        idealTripDays,
        'day',
      )}. Add any window that works for you.`;
    }
    return '';
  }, [poll?.eventOptions?.proposedDuration, proposedDurationLabel, idealTripDays]);

  const { minDate, maxDate, formattedWindow, organiserWindowDays } = useMemo(() => {
    const window = getTripWindow(poll);
    if (!window) {
      return {
        minDate: null,
        maxDate: null,
        formattedWindow: '',
        organiserWindowDays: 0,
      };
    }

    const { start, end } = window;
    return {
      minDate: start,
      maxDate: end,
      formattedWindow: `${format(start, 'EEE d MMM yyyy')} → ${format(end, 'EEE d MMM yyyy')}`,
      organiserWindowDays: differenceInCalendarDays(end, start) + 1,
    };
  }, [poll?.selectedDates, poll?.dates, flexPaddingDays]);

  const savedDays = useMemo(() => {
    if (!savedRanges.length) return [];
    return savedRanges.flatMap((range) => buildDaysBetween(range.from, range.to));
  }, [savedRanges]);

  const [visibleMonth, setVisibleMonth] = useState(() => startOfMonth(new Date()));

  useEffect(() => {
    const candidate = currentRange?.from || availableWindow?.start || minDate;
    if (!candidate) return;
    const candidateMonth = startOfMonth(candidate);
    setVisibleMonth((current) =>
      isSameMonth(current, candidateMonth) ? current : candidateMonth,
    );
  }, [currentRange?.from, minDate, availableWindow]);

  useEffect(() => {
    setCurrentRange({ from: undefined, to: undefined });
    setRangeFeedback(null);
    setSavedRanges(ranges => ranges.flatMap(range => {
      const clamped = clampTripRange(range, poll, today);
      if (!clamped || getRangeLength(clamped.from, clamped.to).days < minTripDays) return [];
      return [{ ...clamped, key: `${clamped.from.toISOString()}_${clamped.to.toISOString()}` }];
    }));
  }, [today, poll, minTripDays]);

  useEffect(() => {
    if (poll?.eventOptions?.proposedDuration) {
      setPreferredDuration(poll.eventOptions.proposedDuration);
    }
  }, [poll?.eventOptions?.proposedDuration]);

  const currentSelectionDetails = useMemo(() => {
    if (!currentRange?.from) return null;
    const start = currentRange.from;
    const end = currentRange.to;
    const { days, nights } = getRangeLength(start, end);
    return { start, end, days, nights };
  }, [currentRange]);

  const clampRange = (range) => {
    return clampTripRange(range, poll);
  };

  const registerRange = (range) => {
    if (!minDate || !maxDate) {
      setRangeFeedback({
        type: 'error',
        message: 'This trip does not have a valid organiser window yet.',
      });
      return false;
    }
    if (!range?.from || !range?.to) {
      return false;
    }

    const clamped = clampRange(range);
    if (!clamped) {
      setRangeFeedback({
        type: 'error',
        message: 'That selection is not valid. Try picking the dates again.',
      });
      return false;
    }

    const { days } = getRangeLength(clamped.from, clamped.to);

    if (days < minTripDays) {
      setRangeFeedback({
        type: 'error',
        message: `Minimum window is ${minTripDays} ${pluralise(
          minTripDays,
          'day',
        )}. You currently have ${days} ${pluralise(days, 'day')}.`,
      });
      return false;
    }

    const key = `${clamped.from.toISOString()}_${clamped.to.toISOString()}`;
    if (savedRanges.some((saved) => saved.key === key)) {
      setRangeFeedback({
        type: 'info',
        message: 'You already saved that window.',
      });
      setCurrentRange({ from: undefined, to: undefined });
      return false;
    }

    setSavedRanges((prev) => [...prev, { key, ...clamped }]);
    setCurrentRange({ from: undefined, to: undefined });
    setRangeFeedback({
      type: 'success',
      message: `Saved ${format(clamped.from, 'EEE d MMM yyyy')} → ${format(
        clamped.to,
        'EEE d MMM yyyy',
      )}.`,
    });
    return true;
  };

  const handleRangeSelect = (range) => {
    setCurrentRange(range || { from: undefined, to: undefined });
    setRangeFeedback(null);
  };

  const handleSaveCurrentRange = () => {
    if (currentRange?.from && currentRange?.to) {
      registerRange(currentRange);
    }
  };

  const clearCurrentRange = () => {
    setCurrentRange({ from: undefined, to: undefined });
    setRangeFeedback(null);
  };

  const addWholeWindow = () => {
    if (!minDate || !maxDate) return;
    registerRange({ from: minDate, to: maxDate });
  };

  const handleRemoveRange = (key) => {
    setSavedRanges((prev) => prev.filter((range) => range.key !== key));
    setRangeFeedback({
      type: 'info',
      message: 'Removed that window.',
    });
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;

    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName || !trimmedEmail) {
      alert('Please provide both your name and email.');
      return;
    }
    if (!savedRanges.length) {
      alert('Add at least one window that suits you.');
      return;
    }
    if (!minDate || !maxDate) {
      alert('This trip does not have a valid organiser range yet.');
      return;
    }

    // Recheck on submission in case this tab stayed open across midnight.
    const validRanges = savedRanges.map(range => clampTripRange(range, poll));
    if (validRanges.some(range => !range || getRangeLength(range.from, range.to).days < minTripDays)) {
      setRangeFeedback({ type: 'error', message: 'Some saved dates have passed. Please choose your remaining travel dates again.' });
      return;
    }

    setIsSubmitting(true);
    setStatus('');

    const titleCaseName = toTitleCase(trimmedName);
    const docId = trimmedEmail;

    const holidayChoices = validRanges.map((range) => ({
      start: range.from.toISOString(),
      end: range.to.toISOString(),
      preferredNights: preferredDuration,
    }));

    const payload = {
      displayName: titleCaseName,
      name: trimmedName.toLowerCase(),
      email: trimmedEmail,
      message,
      eventType: 'holiday',
      holidayChoices,
      preferredDuration,
      updatedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
    };

    try {
      const latestPollResponse = await fetch(`/api/polls/public?id=${encodeURIComponent(pollId)}`);
      const latestPollPayload = await latestPollResponse.json().catch(() => ({}));
      const latestPoll = latestPollPayload?.poll;
      if (!latestPollResponse.ok || !latestPoll || !getTripAvailability(latestPoll)) {
        setStatus(latestPoll ? getTripAvailabilityMessage(latestPoll) : 'This trip is no longer available.');
        return;
      }
      const voteRef = doc(collection(db, 'polls', pollId, 'votes'), docId);
      await setDoc(voteRef, payload, { merge: true });

      logEventIfAvailable('holiday_vote_submitted', {
        pollId,
        name: titleCaseName,
        windowCount: holidayChoices.length,
        preferredNights: preferredDuration,
      });

      await fetch('/api/notifyOrganiserOnVote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          organiserEmail: poll.organiserEmail,
          organiserName: organiser,
          eventTitle,
          pollId,
          voterName: titleCaseName,
          votes: {
            holidayRanges: holidayChoices,
          },
          message,
        }),
      });

      await fetch('/api/addAttendeeToBrevo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: trimmedEmail,
          firstName: titleCaseName,
          lastName: '',
        }),
      });

      await fetch('/api/sendAttendeeEmail', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pollId,
          email: trimmedEmail,
          firstName: titleCaseName,
          eventTitle,
        }),
      });

      setStatus('Thanks! Your travel windows have been saved.');
      setSavedRanges([]);
      setCurrentRange({ from: undefined, to: undefined });
      setRangeFeedback(null);
      if (typeof onSubmitted === 'function') {
        onSubmitted();
      }
    } catch (error) {
      console.error('Failed to submit holiday availability:', error);
      setStatus('Something went wrong. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const savedModifier = (date) => savedDays.includes(date.getTime());
  const organiserModifier = (date) =>
    Boolean(minDate && maxDate && date >= minDate && date <= maxDate);

  const currentRangeDays = currentSelectionDetails?.days || 0;
  const currentRangeHasEnd = Boolean(currentSelectionDetails?.end);
  const canSaveCurrentRange =
    currentRangeHasEnd && currentRangeDays >= minTripDays;
  const currentRangeTooShort =
    currentRangeHasEnd && currentRangeDays > 0 && currentRangeDays < minTripDays;

  return (
    <div className="w-full">
      <div className="text-center mb-6">
        <p className="text-sm text-gray-600">Suggested window from {organiser}:</p>
        <p className="text-lg font-semibold text-blue-700">{formattedWindow || 'TBC'}</p>
        {minDate && maxDate && (
          <p className="text-xs text-gray-500 mt-1">
            {`This spans ${organiserWindowDays} ${pluralise(organiserWindowDays, 'day')}.`}
            {flexPaddingDays
              ? ` You can start up to ${flexPaddingDays} ${pluralise(
                  flexPaddingDays,
                  'day',
                )} earlier or finish up to ${flexPaddingDays} ${pluralise(
                  flexPaddingDays,
                  'day',
                )} later if that helps.`
              : ''}
          </p>
        )}
        {availableWindow && proposedDurationNote && (
          <p className="text-xs text-gray-500 mt-1">{proposedDurationNote}</p>
        )}
        {minTripDays > 1 && (
          <p className="text-xs text-gray-600 mt-2 font-medium">
            {`Minimum window: ${minTripDays} ${pluralise(minTripDays, 'day')}.`}
          </p>
        )}
        {availableWindow && <p className="text-xs text-gray-500 mt-1">
          Drag across the calendar to choose start and finish dates, then save the window below.
        </p>}
        {availableWindow && <p className="text-xs text-gray-500 mt-1">Past days are unavailable. You can still choose today and any remaining travel dates.</p>}
        {!availableWindow && (
          <p role="status" className="mt-3 text-sm text-amber-800">
            {getTripAvailabilityMessage(poll, today)}
          </p>
        )}
        {minDate && maxDate && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={addWholeWindow}
              disabled={!availableWindow || !maxDate || maxDate < today}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded border border-blue-400 text-blue-600 hover:bg-blue-50"
            >
              {minDate < today ? 'Use remaining organiser window' : 'Use whole organiser window'}
            </button>
            <button
              type="button"
              onClick={handleSeeWhoIsGoing}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded border border-purple-400 text-purple-600 hover:bg-purple-50 disabled:opacity-60 disabled:cursor-not-allowed"
              disabled={!pollId}
            >
              See who can go when
            </button>
          </div>
        )}
      </div>

      <div className="flex justify-center mb-4">
        <DayPicker
          mode="range"
          selected={currentRange}
          onSelect={handleRangeSelect}
          disabled={availableWindow ? [{ before: availableWindow.start }, { after: availableWindow.end }] : true}
          excludeDisabled
          month={visibleMonth}
          onMonthChange={(month) => setVisibleMonth(startOfMonth(month))}
          numberOfMonths={
            minDate && maxDate && minDate.getMonth() === maxDate.getMonth() ? 1 : 2
          }
          startMonth={availableWindow?.start || today}
          endMonth={availableWindow?.end || today}
          modifiers={{ saved: savedModifier, organiser: organiserModifier }}
          modifiersClassNames={{
            saved: 'bg-blue-100 text-blue-800 font-semibold',
            organiser: 'bg-blue-50 text-blue-900',
          }}
        />
      </div>

      {currentSelectionDetails && (
        <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-blue-900">Selected window</p>
              <p>
                {format(currentSelectionDetails.start, 'EEE d MMM yyyy')} →{' '}
                {currentSelectionDetails.end
                  ? format(currentSelectionDetails.end, 'EEE d MMM yyyy')
                  : 'Pick an end date'}
              </p>
              {currentSelectionDetails.end ? (
                <p
                  className={`mt-1 text-xs ${
                    currentRangeTooShort ? 'text-red-600' : 'text-blue-800'
                  }`}
                >
                  {currentRangeTooShort
                    ? `Minimum window is ${minTripDays} ${pluralise(
                        minTripDays,
                        'day',
                      )}. You currently have ${currentRangeDays} ${pluralise(
                        currentRangeDays,
                        'day',
                      )}.`
                    : `${currentRangeDays} ${pluralise(
                        currentRangeDays,
                        'day',
                      )} (${currentSelectionDetails.nights} ${pluralise(
                        currentSelectionDetails.nights,
                        'night',
                      )}) selected.`}
                </p>
              ) : (
                <p className="mt-1 text-xs text-blue-800">
                  Select an end date to see the trip length.
                </p>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={clearCurrentRange}
                className="text-xs text-blue-700 hover:text-blue-900 underline"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={handleSaveCurrentRange}
                disabled={!canSaveCurrentRange}
                className={`inline-flex items-center rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  canSaveCurrentRange
                    ? 'bg-blue-600 text-white hover:bg-blue-700'
                    : 'bg-gray-200 text-gray-500 cursor-not-allowed'
                }`}
              >
                Save window
              </button>
            </div>
          </div>
        </div>
      )}

      {rangeFeedback && (
        <div
          className={`mb-4 text-sm text-center ${
            rangeFeedback.type === 'error'
              ? 'text-red-600'
              : rangeFeedback.type === 'success'
              ? 'text-blue-700'
              : 'text-blue-600'
          }`}
        >
          {rangeFeedback.message}
        </div>
      )}

      {availableWindow && savedRanges.length === 0 && (
        <div className="mb-6 rounded border border-dashed border-blue-300 bg-blue-50/50 px-4 py-5 text-center text-xs text-blue-700">
          Add each start and finish that works for you. Saved windows will appear here.
        </div>
      )}

      {savedRanges.length > 0 && (
        <div className="mb-6">
          <p className="text-sm font-semibold text-gray-700 mb-2">
            Your travel windows
          </p>
          <p className="text-xs text-gray-500 mb-3">
            Add as many options as you can. Organisers will see them all.
          </p>
          <div className="space-y-3">
            {savedRanges.map((range) => {
              const { days, nights } = getRangeLength(range.from, range.to);
              return (
                <div
                  key={range.key}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:gap-6">
                    <div>
                      <span className="block text-xs uppercase tracking-wide text-blue-600">
                        Start
                      </span>
                      <span className="font-semibold">
                        {format(range.from, 'EEE d MMM yyyy')}
                      </span>
                    </div>
                    <div>
                      <span className="block text-xs uppercase tracking-wide text-blue-600">
                        Finish
                      </span>
                      <span className="font-semibold">
                        {format(range.to, 'EEE d MMM yyyy')}
                      </span>
                    </div>
                  </div>
                  <div className="text-xs sm:text-sm text-blue-800">
                    {days} {pluralise(days, 'day')} / {nights} {pluralise(nights, 'night')}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveRange(range.key)}
                    className="text-xs font-semibold uppercase tracking-wide text-blue-700 hover:text-blue-900"
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <label className="block text-sm font-medium mb-1">Your name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full border rounded px-3 py-2"
            placeholder="Jamie"
            required
          />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Your email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full border rounded px-3 py-2"
            placeholder="you@example.com"
            required
          />
          <p className="mt-1 text-xs text-gray-500">
            Add your email to get confirmations, reminders, and to edit your vote later.
          </p>
        </div>
      </div>

      <div className="mt-4">
        <label className="block text-sm font-medium mb-1">Ideal trip length</label>
        <select
          value={preferredDuration}
          onChange={(e) => setPreferredDuration(e.target.value)}
          className="w-full border rounded px-3 py-2"
        >
          {HOLIDAY_DURATION_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div className="mt-4">
        <label className="block text-sm font-medium mb-1">
          Message for {organiser}{' '}
          <span className="text-xs text-gray-400">(optional)</span>
        </label>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={3}
          className="w-full border rounded px-3 py-2"
          placeholder="Anything they should know?"
        />
      </div>

      <button
        type="button"
        disabled={isSubmitting || !availableWindow}
        onClick={handleSubmit}
        className={`w-full mt-6 py-3 rounded font-semibold text-white transition ${
          isSubmitting || !availableWindow ? 'bg-gray-500 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'
        }`}
      >
        {isSubmitting ? 'Saving…' : 'Save my availability'}
      </button>

      {status && <p className="mt-4 text-center text-sm text-blue-700">{status}</p>}
    </div>
  );
}
