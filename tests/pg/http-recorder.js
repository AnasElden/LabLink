// Small helper for the evidence scripts: sends real HTTP requests to the running app and writes
// a readable transcript (request, status, chosen headers, body). Session cookies and password
// values are masked, so the files are safe to commit.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { databaseUrl } = require('../../server/db');

const BASE = process.env.LABLINK_URL || `http://localhost:${process.env.PORT || 3000}`;
const SHOW_HEADERS = ['content-type', 'location', 'set-cookie', 'retry-after', 'x-content-type-options', 'x-frame-options', 'referrer-policy'];
const SECRET_VALUES = [process.env.SEED_STUDENT_PASSWORD, process.env.SEED_STAFF_PASSWORD].filter(Boolean);

function mask(text) {
  let t = String(text);
  for (const s of SECRET_VALUES) t = t.split(s).join('<password>');
  return t.replace(/lablink\.sid=[^;\s"]+/g, 'lablink.sid=<session id>');
}

function recorder(file, title) {
  const lines = [`# ${title}`, `# ${new Date().toISOString()}  against ${BASE}`, ''];
  const cookies = {};
  let n = 0;

  async function send(label, method, url, { as, body, raw, headers = {}, show = SHOW_HEADERS, bodyLimit = 600 } = {}) {
    n++;
    const h = { ...headers };
    if (body !== undefined) h['Content-Type'] = h['Content-Type'] || 'application/json';
    if (as && cookies[as]) h.Cookie = cookies[as];
    const payload = raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined;
    const res = await fetch(BASE + url, { method, headers: h, body: payload });
    const text = await res.text();
    const set = res.headers.get('set-cookie');
    if (set && as) cookies[as] = set.split(';')[0];

    lines.push(`## ${n}. ${label}`);
    lines.push(`> ${method} ${url}${as ? `   (as ${as})` : ''}`);
    for (const [k, v] of Object.entries(h)) lines.push(`> ${k}: ${mask(v)}`);
    if (payload !== undefined) lines.push(`> ${mask(payload.length > 300 ? payload.slice(0, 300) + ` ...(${payload.length} bytes)` : payload)}`);
    lines.push(`< ${res.status} ${res.statusText}`);
    for (const k of show) { const v = res.headers.get(k); if (v) lines.push(`< ${k}: ${mask(v)}`); }
    if (text) lines.push(`< ${mask(text.length > bodyLimit ? text.slice(0, bodyLimit) + ` ...(${text.length} bytes)` : text)}`);
    lines.push('');
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    return { status: res.status, body: json, headers: res.headers };
  }

  async function login(as, email, password) {
    return send(`Log in as ${email}`, 'POST', '/api/login', { as, body: { email, password } });
  }

  function note(text) { lines.push(...text.split('\n').map((l) => `   ${l}`), ''); }

  let db;
  async function sql(label, text, params = []) {
    if (!db) { db = new Client({ connectionString: databaseUrl() }); await db.connect(); }
    const { rows } = await db.query(text, params);
    // Parameters and rows go through mask() too: a check may pass a password as a parameter.
    lines.push(`## DB check: ${label}`, `> ${text.replace(/\s+/g, ' ').trim()}  ${params.length ? mask(JSON.stringify(params)) : ''}`);
    lines.push(rows.length ? rows.map((r) => `= ${mask(JSON.stringify(r))}`).join('\n') : '= (no rows)', '');
    return rows;
  }

  function expect(cond, what) { lines.push(`${cond ? 'PASS' : 'FAIL'}: ${what}`, ''); if (!cond) process.exitCode = 1; return cond; }

  async function save() {
    if (db) await db.end();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const out = lines.join('\n') + '\n';
    // Last line of defence: never write a file that still contains a password or session secret.
    const secrets = [...SECRET_VALUES, process.env.SESSION_SECRET].filter(Boolean);
    if (secrets.some((s) => out.includes(s)) || /lablink\.sid=s%3A/.test(out)) {
      throw new Error(`${path.basename(file)}: a secret value would be written; file not saved.`);
    }
    fs.writeFileSync(file, out);
    const fails = lines.filter((l) => l.startsWith('FAIL')).length;
    const passes = lines.filter((l) => l.startsWith('PASS')).length;
    console.log(`${path.basename(file)}: ${passes} pass, ${fails} fail`);
  }

  return { send, login, note, sql, expect, save };
}

module.exports = { recorder, BASE };
