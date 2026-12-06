const express = require('express');
const { query, transaction } = require('../db');
const { requireRole } = require('../middleware/auth');
const { isPositiveInt, validateEquipment, CATEGORIES } = require('../validation');

const router = express.Router();

// Status is worked out from data, never stored: maintenance flag, then any approved booking covering now.
const STATUS_SQL = `
  CASE
    WHEN e.under_maintenance THEN 'maintenance'
    WHEN busy.equipment_id IS NOT NULL THEN 'booked'
    ELSE 'available'
  END`;
// Items with an approved booking that covers the current time.
const BUSY_JOIN = `
  LEFT JOIN (
    SELECT DISTINCT equipment_id FROM bookings
    WHERE status = 'Approved' AND start_time <= now() AND end_time > now()
  ) busy ON busy.equipment_id = e.id`;

// J1: GET /api/equipment?search=&category=&available=true
router.get('/', async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const available = req.query.available === 'true';

    if (search.length > 100) return res.status(400).json({ error: 'Search text is too long (max 100 characters).' });
    if (category && !CATEGORIES.includes(category)) return res.status(400).json({ error: `Unknown category "${category}".` });

    const params = [];
    const where = [];
    if (search) {
      // Escape LIKE wildcards so "%" and "_" are searched literally.
      params.push(`%${search.replace(/[\\%_]/g, (c) => '\\' + c)}%`);
      where.push(`(e.name ILIKE $${params.length} OR e.description ILIKE $${params.length})`);
    }
    if (category) {
      params.push(category);
      where.push(`e.category = $${params.length}`);
    }

    const sql = `
      SELECT * FROM (
        SELECT e.id, e.name, e.category, e.lab_location, e.description, e.under_maintenance, ${STATUS_SQL} AS status
        FROM equipment e
        ${BUSY_JOIN}
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ) t
      ${available ? "WHERE t.status = 'available'" : ''}
      ORDER BY t.name`;

    const { rows } = await query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// GET /api/equipment/:id  (with upcoming Pending/Approved bookings)
router.get('/:id', async (req, res, next) => {
  try {
    if (!isPositiveInt(req.params.id)) return res.status(400).json({ error: 'Equipment id must be a positive whole number.' });
    const id = Number(req.params.id);

    const { rows } = await query(
      `SELECT e.id, e.name, e.category, e.lab_location, e.description, e.under_maintenance, ${STATUS_SQL} AS status
       FROM equipment e ${BUSY_JOIN} WHERE e.id = $1`, [id]);
    if (!rows.length) return res.status(404).json({ error: 'Equipment not found.' });

    const upcoming = await query(
      `SELECT id, start_time, end_time, status FROM bookings
       WHERE equipment_id = $1 AND status IN ('Pending', 'Approved') AND end_time > now()
       ORDER BY start_time`, [id]);

    res.json({ ...rows[0], upcoming: upcoming.rows });
  } catch (err) {
    next(err);
  }
});

// ---------- Staff: add, edit, delete equipment ----------

const ITEM_SQL = `SELECT e.id, e.name, e.category, e.lab_location, e.description, e.under_maintenance, ${STATUS_SQL} AS status
  FROM equipment e ${BUSY_JOIN} WHERE e.id = $1`;

function fieldErrors(res, errors) {
  return res.status(400).json({ error: 'Please fix the highlighted fields.', fields: errors });
}

// POST /api/equipment  (staff)
router.post('/', requireRole('staff'), async (req, res, next) => {
  const { errors, value } = validateEquipment(req.body);
  if (Object.keys(errors).length) return fieldErrors(res, errors);
  try {
    const ins = await query(
      `INSERT INTO equipment (name, category, lab_location, description, under_maintenance)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [value.name, value.category, value.lab_location, value.description || null, value.under_maintenance]);
    const { rows } = await query(ITEM_SQL, [ins.rows[0].id]);
    res.status(201).location(`/api/equipment/${rows[0].id}`).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// PUT /api/equipment/:id  (staff, replaces all editable fields)
router.put('/:id', requireRole('staff'), async (req, res, next) => {
  if (!isPositiveInt(req.params.id)) return res.status(400).json({ error: 'Equipment id must be a positive whole number.' });
  const { errors, value } = validateEquipment(req.body);
  if (Object.keys(errors).length) return fieldErrors(res, errors);
  try {
    const upd = await query(
      `UPDATE equipment SET name = $2, category = $3, lab_location = $4, description = $5, under_maintenance = $6
       WHERE id = $1 RETURNING id`,
      [Number(req.params.id), value.name, value.category, value.lab_location, value.description || null, value.under_maintenance]);
    if (!upd.rows.length) return res.status(404).json({ error: 'Equipment not found.' });
    const { rows } = await query(ITEM_SQL, [upd.rows[0].id]);
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/equipment/:id  (staff)
// Business rule: only an item that has never been booked can be deleted. Items with bookings keep
// their history; staff mark them "under maintenance" instead.
router.delete('/:id', requireRole('staff'), async (req, res, next) => {
  if (!isPositiveInt(req.params.id)) return res.status(400).json({ error: 'Equipment id must be a positive whole number.' });
  const id = Number(req.params.id);
  try {
    const outcome = await transaction(async (client) => {
      // Same row lock as booking creation, so a delete and a new booking cannot interleave.
      const eq = await client.query('SELECT id FROM equipment WHERE id = $1 FOR UPDATE', [id]);
      if (!eq.rows.length) return { status: 404, body: { error: 'Equipment not found.' } };
      // SUM(CASE ...) rather than count(*) FILTER (...): pg-mem (used by npm test) ignores FILTER and
      // would count cancelled bookings as active. Both forms give the same result on PostgreSQL.
      const counts = (await client.query(
        `SELECT COALESCE(SUM(CASE WHEN status IN ('Pending', 'Approved') THEN 1 ELSE 0 END), 0)::int AS active, count(*)::int AS total
         FROM bookings WHERE equipment_id = $1`, [id])).rows[0];
      if (counts.active > 0) {
        return { status: 409, body: { error: `This item has ${counts.active} pending or approved booking(s). Resolve them before deleting.` } };
      }
      if (counts.total > 0) {
        return { status: 409, body: { error: 'This item has booking history, so it cannot be deleted. Mark it as under maintenance instead.' } };
      }
      await client.query('DELETE FROM equipment WHERE id = $1', [id]);
      return { status: 204 };
    });
    if (outcome.status === 204) return res.status(204).end();
    res.status(outcome.status).json(outcome.body);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
