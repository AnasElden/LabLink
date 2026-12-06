// Security evidence: verifies each control in docs/security.md against the running app (npm start +
// PostgreSQL) and writes evidence/security/. Passwords, hashes and session ids are never written out.
//   node tests/pg/security-evidence.js
const { execFileSync } = require('child_process');
const fs = require('fs');
const { recorder } = require('./http-recorder');

const S = process.env.SEED_STUDENT_PASSWORD;
const T = process.env.SEED_STAFF_PASSWORD;
const OUT = 'evidence/security';
const slot = new Date(Date.now() + (420 + Math.floor(Math.random() * 200)) * 864e5);
slot.setUTCHours(9, 0, 0, 0);
const at = (h) => new Date(slot.getTime() + h * 3600e3).toISOString();

async function accessControl() {
  const r = recorder(`${OUT}/01-access-control.txt`, 'T1 role checks and T2 ownership (IDOR) on every protected route');
  await r.login('student', 'student@lablink.test', S);
  await r.login('student2', 'student2@lablink.test', S);
  await r.login('staff', 'staff@lablink.test', T);
  const b = await r.send('Setup: student creates a booking', 'POST', '/api/bookings', { as: 'student', body: { equipment_id: 7, start_time: at(0), end_time: at(2), purpose: 'Security evidence booking' } });
  const id = b.body.id;
  const item = { name: 'Access check item', category: 'cameras', lab_location: 'Media Lab' };
  // route, method, body, expected for [anonymous, student, staff]
  const matrix = [
    ['GET', '/api/bookings/mine', undefined, [401, 200, 200]],
    ['GET', '/api/bookings?status=Pending', undefined, [401, 403, 200]],
    ['POST', '/api/bookings', { equipment_id: 7, start_time: at(5), end_time: at(6), purpose: 'Matrix check booking' }, [401, null, 403]],
    ['PATCH', `/api/bookings/${id}/status`, { status: 'Approved' }, [401, 403, null]],
    ['POST', '/api/equipment', item, [401, 403, null]],
    ['PUT', '/api/equipment/7', { ...item, name: 'DSLR Camera', category: 'cameras', description: 'Canon EOS with 18-55mm lens' }, [401, 403, null]],
    ['DELETE', '/api/equipment/7', undefined, [401, 403, null]]
  ];
  const table = ['| Route | anonymous | student | staff |', '|---|---|---|---|'];
  for (const [method, url, body, want] of matrix) {
    const got = [];
    for (const [i, as] of [undefined, 'student', 'staff'].entries()) {
      if (want[i] === null) { got.push('(allowed, not sent here)'); continue; }
      const res = await r.send(`${method} ${url} as ${as || 'anonymous'}`, method, url, { as, body, bodyLimit: 150 });
      r.expect(res.status === want[i], `${method} ${url} as ${as || 'anonymous'} -> ${res.status} (expected ${want[i]})`);
      got.push(String(res.status));
    }
    table.push(`| \`${method} ${url.replace(String(id), ':id')}\` | ${got.join(' | ')} |`);
  }
  r.note(['Summary:', ...table].join('\n'));
  const idor = await r.send('T2: another student cancels this booking', 'PATCH', `/api/bookings/${id}/status`, { as: 'student2', body: { status: 'Cancelled' } });
  r.expect(idor.status === 403, '403: only the owner can cancel');
  r.expect((await r.sql('booking unchanged', 'SELECT id, status FROM bookings WHERE id = $1', [id]))[0].status === 'Pending', 'still Pending');
  const mine = await r.send('T2: second student lists own bookings', 'GET', '/api/bookings/mine', { as: 'student2', bodyLimit: 200 });
  r.expect(!mine.body.some((x) => x.id === id), 'the other student\'s booking is not included');
  await r.send('Clean-up: owner cancels', 'PATCH', `/api/bookings/${id}/status`, { as: 'student', body: { status: 'Cancelled' } });
  await r.save();
}

async function injection() {
  const r = recorder(`${OUT}/02-injection-and-xss.txt`, 'T3 SQL injection and T4 stored XSS');
  await r.login('student', 'student@lablink.test', S);
  await r.login('staff', 'staff@lablink.test', T);
  const before = (await r.sql('row counts before', 'SELECT (SELECT count(*) FROM equipment)::int AS equipment, (SELECT count(*) FROM users)::int AS users'))[0];
  for (const q of ["' OR 1=1 --", "'; DROP TABLE equipment; --", "%", "_", "\\"]) {
    const res = await r.send(`search=${q}`, 'GET', `/api/equipment?search=${encodeURIComponent(q)}`);
    r.expect(res.status === 200 && res.body.length === 0, `treated as literal text: ${res.body.length} matches`);
  }
  r.expect((await r.send('id = 1 OR 1=1', 'GET', `/api/equipment/${encodeURIComponent('1 OR 1=1')}`)).status === 400, '400: ids must be whole numbers');
  r.expect((await r.send("category = sensors' --", 'GET', `/api/equipment?category=${encodeURIComponent("sensors' --")}`)).status === 400, '400: category whitelist');
  r.expect((await r.send('login with SQL in email', 'POST', '/api/login', { body: { email: "' OR '1'='1", password: "' OR '1'='1" } })).status === 401, '401: no login bypass');
  const after = (await r.sql('row counts after', 'SELECT (SELECT count(*) FROM equipment)::int AS equipment, (SELECT count(*) FROM users)::int AS users'))[0];
  r.expect(after.equipment === before.equipment && after.users === before.users, 'tables intact');

  const payload = '<script>alert(1)</script><img src=x onerror="alert(2)"> scope';
  const b = await r.send('T4: booking purpose containing HTML/script', 'POST', '/api/bookings', { as: 'student', body: { equipment_id: 7, start_time: at(10), end_time: at(11), purpose: payload } });
  r.expect(b.status === 201 && b.body.purpose === payload, 'stored and returned unchanged, as JSON (content-type application/json, nosniff)');
  const list = await r.send('Staff list returns it as JSON text', 'GET', '/api/bookings?status=Pending', { as: 'staff', bodyLimit: 1 });
  r.expect(list.headers.get('content-type').startsWith('application/json'), 'never served as HTML');
  r.note('Browser side: the staff table renders purpose with textContent. tests/browser/regression.js\n"(cont.) staff view: payload text visible, no <img> injected, no script ran" passes in Chrome and Edge\n(evidence/quality/regression-*.txt).');
  await r.send('Clean-up: owner cancels', 'PATCH', `/api/bookings/${b.body.id}/status`, { as: 'student', body: { status: 'Cancelled' } });
  await r.save();
}

async function csrf() {
  const r = recorder(`${OUT}/03-csrf.txt`, 'T5 cross-site request forgery');
  await r.login('staff', 'staff@lablink.test', T);
  r.note('An attacker page can make the browser send a cross-site <form> POST with the victim\'s cookie only\nif SameSite allows it, and a form can only send urlencoded, multipart or text/plain bodies.\nBoth defences are checked: such bodies are refused (415) even WITH a valid staff cookie.');
  const evil = { Origin: 'https://evil.example' };
  for (const [type, raw] of [['application/x-www-form-urlencoded', 'status=Approved'], ['multipart/form-data; boundary=x', '--x\r\nContent-Disposition: form-data; name="status"\r\n\r\nApproved\r\n--x--'], ['text/plain', '{"status":"Approved"}']]) {
    const res = await r.send(`Form-style ${type.split(';')[0]} body with staff cookie`, 'PATCH', '/api/bookings/1/status', { as: 'staff', raw, headers: { 'Content-Type': type, ...evil } });
    r.expect(res.status === 415, '415, nothing changed');
    const res2 = await r.send(`Form-style ${type.split(';')[0]} POST to create equipment`, 'POST', '/api/equipment', { as: 'staff', raw, headers: { 'Content-Type': type, ...evil } });
    r.expect(res2.status === 415, '415, nothing created');
  }
  const login = await r.send('Cookie attributes', 'POST', '/api/login', { body: { email: 'staff@lablink.test', password: T } });
  const c = login.headers.get('set-cookie');
  r.expect(/SameSite=Lax/i.test(c) && /HttpOnly/i.test(c), 'SameSite=Lax (not sent on cross-site POST) and HttpOnly');
  await r.save();
}

async function passwords() {
  const r = recorder(`${OUT}/04-login-limit-and-passwords.txt`, 'T6 password guessing and T7 password storage');
  const email = `limit-check-${Date.now()}@lablink.test`;
  for (let i = 1; i <= 5; i++) {
    const res = await r.send(`Wrong password ${i}/5`, 'POST', '/api/login', { body: { email, password: `guess-${i}` } });
    r.expect(res.status === 401, '401');
  }
  const locked = await r.send('6th attempt within 15 minutes', 'POST', '/api/login', { body: { email, password: 'guess-6' } });
  r.expect(locked.status === 429 && Number(locked.headers.get('retry-after')) > 0, '429 Too Many Requests with Retry-After');
  r.expect((await r.send('Other accounts are not affected', 'POST', '/api/login', { body: { email: 'student@lablink.test', password: S } })).status === 200, '200');
  r.note('(The limit counts per email + client address, in memory. Limits: docs/security.md and docs/open-defects.md O-04.)');

  const rows = await r.sql('stored passwords (hash prefix and length only)', `SELECT email, substr(password_hash, 1, 7) AS hash_prefix, length(password_hash) AS hash_length FROM users ORDER BY id`);
  r.expect(rows.every((x) => x.hash_prefix.startsWith('$2') && x.hash_prefix.endsWith('10$') && x.hash_length === 60), 'bcrypt hashes, cost 10, 60 characters');
  const plain = await r.sql('no plaintext password stored (parameters masked in this file)', 'SELECT count(*)::int AS matches FROM users WHERE password_hash = $1 OR password_hash = $2', ['<student password>', '<staff password>'].map((_, i) => [S, T][i]));
  r.expect(plain[0].matches === 0, 'no row stores a seed password as plain text');
  const body = await r.send('Login response body', 'POST', '/api/login', { body: { email: 'staff@lablink.test', password: T } });
  r.expect(!JSON.stringify(body.body).includes('$2'), 'no hash in API responses');
  await r.save();
}

async function sessionAndHeaders() {
  const r = recorder(`${OUT}/05-session-headers-limits.txt`, 'T8 sessions, T11 headers, T12 request limits');
  const a = await r.send('Login 1', 'POST', '/api/login', { body: { email: 'student@lablink.test', password: S } });
  const b = await r.send('Login 2 (same user)', 'POST', '/api/login', { body: { email: 'student@lablink.test', password: S } });
  const sid = (x) => x.headers.get('set-cookie').split(';')[0];
  r.expect(sid(a) !== sid(b), 'a new session id on every login (prevents session fixation)');
  r.expect(/Max-Age|Expires/i.test(a.headers.get('set-cookie')), 'cookie expires (8 hours)');
  r.note('Production (NODE_ENV=production behind HTTPS) adds Secure to the cookie: checked in the local\nproduction rehearsal, docs/deploy.md ("Rehearsed locally").');
  for (const url of ['/landing.html', '/api/equipment', '/js/api.js', '/health', '/api/nothing']) {
    const res = await r.send(`Headers on ${url}`, 'GET', url, { bodyLimit: 80, show: ['content-type', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'x-powered-by'] });
    r.expect(res.headers.get('x-content-type-options') === 'nosniff' && res.headers.get('x-frame-options') === 'DENY' && !res.headers.get('x-powered-by'), 'nosniff, DENY framing, no X-Powered-By');
  }
  r.expect((await r.send('Body over 10 kB', 'POST', '/api/login', { raw: JSON.stringify({ x: 'a'.repeat(20000) }), headers: { 'Content-Type': 'application/json' } })).status === 413, '413');
  const crash = await r.send('Malformed JSON', 'POST', '/api/login', { raw: '{"a":', headers: { 'Content-Type': 'application/json' } });
  r.expect(crash.status === 400 && !/at \w+ \(|node_modules/.test(JSON.stringify(crash.body)), '400 with a short message, no stack trace');
  await r.save();
}

async function secrets() {
  const lines = ['# T13 secrets in the repository', `# ${new Date().toISOString()}`, ''];
  const tracked = execFileSync('git', ['ls-files'], { encoding: 'utf8' }).split('\n').filter(Boolean);
  const envTracked = tracked.filter((f) => /(^|\/)\.env$/.test(f));
  lines.push(`> git ls-files | .env files tracked: ${envTracked.length ? envTracked.join(', ') : 'none'}`);
  lines.push(`> .gitignore lists .env: ${/^\.env$/m.test(fs.readFileSync('.gitignore', 'utf8')) ? 'yes' : 'NO'}`);
  const secretValues = [process.env.SEED_STUDENT_PASSWORD, process.env.SEED_STAFF_PASSWORD, process.env.SESSION_SECRET, new URL(process.env.DATABASE_URL).password].filter(Boolean);
  let hits = 0;
  for (const f of tracked) {
    let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
    if (secretValues.some((s) => t.includes(s))) { hits++; lines.push(`! secret value found in ${f}`); }
  }
  lines.push(`> real secret values (from the local .env) found in ${tracked.length} tracked files: ${hits}`);
  const history = execFileSync('git', ['log', '--all', '-p', '--format=%H'], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 });
  const histHits = secretValues.filter((s) => history.includes(s)).length;
  lines.push(`> real secret values found anywhere in git history (all commits, all branches): ${histHits}`);
  lines.push('> .env.example holds placeholders only (change_me...); Render generates SESSION_SECRET and asks for the seed passwords.');
  const ok = !envTracked.length && hits === 0 && histHits === 0;
  lines.push('', `${ok ? 'PASS' : 'FAIL'}: no secrets committed`);
  fs.writeFileSync(`${OUT}/06-secrets-in-repo.txt`, lines.join('\n') + '\n');
  console.log(`06-secrets-in-repo.txt: ${ok ? '1 pass, 0 fail' : 'FAIL'}`);
  if (!ok) process.exitCode = 1;
}

(async () => {
  await accessControl();
  await injection();
  await csrf();
  await passwords();
  await sessionAndHeaders();
  await secrets();
})().catch((err) => { console.error(err); process.exit(2); });
