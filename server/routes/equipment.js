const express = require('express');
const { query } = require('../db');
const { isPositiveInt } = require('../validation');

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

const CATEGORIES = ['microcontrollers', 'electronics', 'sensors', 'cameras', 'laptops'];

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

module.exports = router;
