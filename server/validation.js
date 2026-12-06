// Server-side validation. The browser checks are a convenience; these are the real rules.

const MAX_DAYS = 7;
const STATUSES = ['Pending', 'Approved', 'Rejected', 'Returned', 'Cancelled'];
const TRANSITIONS = {
  Pending: ['Approved', 'Rejected', 'Cancelled'],
  Approved: ['Returned']
};

function isPositiveInt(v) {
  return /^\d+$/.test(String(v)) && Number(v) > 0 && Number(v) <= 2147483647;
}

// Returns { errors, value }. errors is {} when the body is valid.
function validateBooking(body, now = new Date()) {
  const errors = {};
  const b = body || {};

  if (b.equipment_id === undefined || b.equipment_id === null || b.equipment_id === '') errors.equipment_id = 'Equipment is required.';
  else if (!isPositiveInt(b.equipment_id)) errors.equipment_id = 'Equipment id must be a positive whole number.';

  const start = typeof b.start_time === 'string' && b.start_time ? new Date(b.start_time) : null;
  const end = typeof b.end_time === 'string' && b.end_time ? new Date(b.end_time) : null;

  if (!b.start_time) errors.start_time = 'Start date and time is required.';
  else if (!start || isNaN(start)) errors.start_time = 'Start date and time is not a valid date.';
  else if (start <= now) errors.start_time = 'Start must be in the future.';

  if (!b.end_time) errors.end_time = 'End date and time is required.';
  else if (!end || isNaN(end)) errors.end_time = 'End date and time is not a valid date.';
  else if (start && !isNaN(start) && end <= start) errors.end_time = 'End must be after the start.';
  else if (start && !isNaN(start) && end - start > MAX_DAYS * 24 * 3600 * 1000) errors.end_time = `A booking can be at most ${MAX_DAYS} days.`;

  const purpose = typeof b.purpose === 'string' ? b.purpose.trim() : '';
  if (!purpose) errors.purpose = 'Purpose is required.';
  else if (purpose.length < 10 || purpose.length > 300) errors.purpose = 'Purpose must be 10 to 300 characters.';

  return {
    errors,
    value: { equipment_id: Number(b.equipment_id), start_time: start, end_time: end, purpose }
  };
}

function canTransition(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}

module.exports = { validateBooking, canTransition, isPositiveInt, STATUSES, MAX_DAYS };
