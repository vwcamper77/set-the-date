export async function createPollRequest(payload) {
  const response = await fetch('/api/polls/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Unable to create poll.');
  }
  return data;
}

export async function loadPublicPoll(pollId) {
  const response = await fetch(`/api/polls/public?id=${encodeURIComponent(pollId)}`);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Unable to load poll.');
  }
  return data.poll;
}

export async function manageOrganiserPoll(payload) {
  const response = await fetch('/api/organiser/managePoll', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || 'Unable to update poll.');
  }
  return data;
}
