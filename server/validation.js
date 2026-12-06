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

const CATEGORIES = ['microcontrollers', 'electronics', 'sensors', 'cameras', 'laptops'];

// Staff equipment form (add or edit). Returns { errors, value }.
function validateEquipment(body) {
  const errors = {};
  const b = body || {};
  const text = (v) => (typeof v === 'string' ? v.trim() : '');
  const name = text(b.name);
  const category = text(b.category);
  const lab_location = text(b.lab_location);
  const description = b.description === undefined || b.description === null ? '' : text(b.description);

  if (!name) errors.name = 'Name is required.';
  else if (name.length < 2 || name.length > 100) errors.name = 'Name must be 2 to 100 characters.';
  if (!category) errors.category = 'Category is required.';
  else if (!CATEGORIES.includes(category)) errors.category = `Category must be one of: ${CATEGORIES.join(', ')}.`;
  if (!lab_location) errors.lab_location = 'Lab location is required.';
  else if (lab_location.length < 2 || lab_location.length > 100) errors.lab_location = 'Lab location must be 2 to 100 characters.';
  if (b.description !== undefined && b.description !== null && typeof b.description !== 'string') errors.description = 'Description must be text.';
  else if (description.length > 500) errors.description = 'Description can be at most 500 characters.';
  if (b.under_maintenance !== undefined && typeof b.under_maintenance !== 'boolean') errors.under_maintenance = 'Under maintenance must be true or false.';

  return { errors, value: { name, category, lab_location, description, under_maintenance: b.under_maintenance === true } };
}

function canTransition(from, to) {
  return (TRANSITIONS[from] || []).includes(to);
}

module.exports = { validateBooking, validateEquipment, canTransition, isPositiveInt, STATUSES, MAX_DAYS, CATEGORIES };
