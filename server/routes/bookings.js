const express = require('express');
const { query, transaction } = require('../db');
const { requireLogin, requireRole } = require('../middleware/auth');
const { validateBooking, canTransition, isPositiveInt, STATUSES } = require('../validation');

const router = express.Router();

const BOOKING_COLUMNS = `
  b.id, b.equipment_id, b.student_id, b.start_time, b.end_time, b.purpose, b.status,
  b.reject_reason, b.decided_by, b.decided_at, b.created_at,
  e.name AS equipment_name, e.lab_location, u.name AS student_name`;
const BOOKING_FROM = `
  FROM bookings b
  JOIN equipment e ON e.id = b.equipment_id
  JOIN users u ON u.id = b.student_id`;

// Small error type so the transaction can stop with a chosen HTTP status.
class HttpError extends Error {
  constructor(status, message, fields) { super(message); this.status = status; this.fields = fields; }
}

// J2: POST /api/bookings  (students only)
router.post('/', requireRole('student'), async (req, res, next) => {
  const { errors, value } = validateBooking(req.body);
  if (Object.keys(errors).length) {
    return res.status(400).json({ error: 'Please fix the highlighted fields.', fields: errors });
  }

  try {
    const booking = await transaction(async (client) => {
      // Lock the equipment row so two requests for the same item are checked one after the other.
      const eq = await client.query('SELECT id, under_maintenance FROM equipment WHERE id = $1 FOR UPDATE', [value.equipment_id]);
      if (!eq.rows.length) throw new HttpError(400, 'Please fix the highlighted fields.', { equipment_id: 'This equipment does not exist.' });
      if (eq.rows[0].under_maintenance) throw new HttpError(409, 'This item is under maintenance and cannot be booked.');

      // Business rule: no overlapping Pending or Approved booking for the same item.
      const clash = await client.query(
        `SELECT id, status FROM bookings
         WHERE equipment_id = $1 AND status IN ('Pending', 'Approved')
           AND start_time < $3 AND end_time > $2
         LIMIT 1`,
        [value.equipment_id, value.start_time, value.end_time]);
      if (clash.rows.length) {
        throw new HttpError(409, `This item already has a ${clash.rows[0].status.toLowerCase()} booking in that time. Choose another slot.`);
      }

      const ins = await client.query(
        `INSERT INTO bookings (equipment_id, student_id, start_time, end_time, purpose, status)
         VALUES ($1, $2, $3, $4, $5, 'Pending') RETURNING id`,
        [value.equipment_id, req.session.user.id, value.start_time, value.end_time, value.purpose]);
      const full = await client.query(`SELECT ${BOOKING_COLUMNS} ${BOOKING_FROM} WHERE b.id = $1`, [ins.rows[0].id]);
      return full.rows[0];
    });

    res.status(201).location(`/api/bookings/${booking.id}`).json(booking);
  } catch (err) {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, fields: err.fields });
    next(err);
  }
});

// GET /api/bookings/mine  (the logged-in student's own bookings)
router.get('/mine', requireLogin, async (req, res, next) => {
  try {
    const { rows } = await query(`SELECT ${BOOKING_COLUMNS} ${BOOKING_FROM} WHERE b.student_id = $1 ORDER BY b.id DESC`, [req.session.user.id]);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// GET /api/bookings?status=Pending  (staff only)
router.get('/', requireRole('staff'), async (req, res, next) => {
  try {
    const status = req.query.status;
    if (status && !STATUSES.includes(status)) return res.status(400).json({ error: `Unknown status "${status}".` });
    const { rows } = status
      ? await query(`SELECT ${BOOKING_COLUMNS} ${BOOKING_FROM} WHERE b.status = $1 ORDER BY b.start_time`, [status])
      : await query(`SELECT ${BOOKING_COLUMNS} ${BOOKING_FROM} ORDER BY b.start_time`);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// J3: PATCH /api/bookings/:id/status  { status, reason }
// Staff: Approved, Rejected, Returned. Student: Cancelled on their own Pending booking.
router.patch('/:id/status', requireLogin, async (req, res, next) => {
  if (!isPositiveInt(req.params.id)) return res.status(400).json({ error: 'Booking id must be a positive whole number.' });
  const id = Number(req.params.id);
  const user = req.session.user;
  const status = req.body && req.body.status;
  const reason = typeof (req.body && req.body.reason) === 'string' ? req.body.reason.trim() : '';

  if (!STATUSES.includes(status) || status === 'Pending') {
    return res.status(400).json({ error: 'Status must be Approved, Rejected, Returned or Cancelled.' });
  }
  if (status === 'Cancelled' ? user.role !== 'student' : user.role !== 'staff') {
    return res.status(403).json({ error: status === 'Cancelled' ? 'Only the student who made a booking can cancel it.' : 'Only lab staff can change a booking status.' });
  }
  if (status === 'Rejected' && (reason.length < 3 || reason.length > 300)) {
    return res.status(400).json({ error: 'A reason (3 to 300 characters) is required when rejecting.', fields: { reject_reason: 'Give a reason for the student.' } });
  }

  try {
    const updated = await transaction(async (client) => {
      const cur = await client.query('SELECT id, student_id, status FROM bookings WHERE id = $1 FOR UPDATE', [id]);
      if (!cur.rows.length) throw new HttpError(404, 'Booking not found.');
      const b = cur.rows[0];
      if (status === 'Cancelled' && b.student_id !== user.id) throw new HttpError(403, 'You can only cancel your own bookings.');
      if (!canTransition(b.status, status)) throw new HttpError(400, `A ${b.status} booking cannot become ${status}.`);

      if (status === 'Cancelled') {
        await client.query(`UPDATE bookings SET status = 'Cancelled' WHERE id = $1`, [id]);
      } else {
        await client.query(
          `UPDATE bookings SET status = $2, reject_reason = $3, decided_by = $4, decided_at = now() WHERE id = $1`,
          [id, status, status === 'Rejected' ? reason : null, user.id]);
      }
      const full = await client.query(`SELECT ${BOOKING_COLUMNS} ${BOOKING_FROM} WHERE b.id = $1`, [id]);
      return full.rows[0];
    });
    res.json(updated);
  } catch (err) {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

module.exports = router;
