// Checks that a login sticks for the very next request, against the real app (PostgreSQL session store).
// Two client behaviours are compared:
//   body    - waits for the full login response, like public/js/api.js (await res.text())
//   headers - sends the next request as soon as the response headers arrive (a client mistake)
// express-session holds back the last byte of the response until the session is saved, so only
// the "headers" client can get ahead of the save. See docs/defect-log.md, N-01.
//   node tests/pg/session-race-check.js [port] [rounds]
// Sends X-Forwarded-Proto: https so it also works against a NODE_ENV=production server.
require('dotenv').config({ quiet: true });

const PORT = process.argv[2] || process.env.PORT || 3000;
const ROUNDS = Number(process.argv[3] || 100);
const BASE = `http://localhost:${PORT}`;
const proto = { 'X-Forwarded-Proto': 'https' };

async function round(readBody) {
  const r = await fetch(`${BASE}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...proto },
    body: JSON.stringify({ email: 'staff@lablink.test', password: process.env.SEED_STAFF_PASSWORD }) });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const body = readBody ? r.text() : null;
  if (readBody) await body;
  const me = await fetch(`${BASE}/api/me`, { headers: { Cookie: cookie, ...proto } });
  await me.text();
  if (!readBody) await r.text();
  return me.status;
}

(async () => {
  const health = await (await fetch(`${BASE}/health`)).json();
  console.log(`[${new Date().toISOString()}] server on port ${PORT}, startedAt ${health.startedAt}, ${ROUNDS} rounds each`);
  let appFails = 0;
  for (const [mode, readBody] of [['body (like api.js)', true], ['headers only', false]]) {
    let fails = 0;
    for (let i = 0; i < ROUNDS; i++) if ((await round(readBody)) !== 200) fails++;
    if (readBody) appFails = fails;
    console.log(`  ${mode.padEnd(20)} next request logged out: ${fails}/${ROUNDS}`);
  }
  console.log(appFails ? 'FAIL: the app\'s own client loses the login' : 'PASS: a client that reads the response (as the app does) never loses the login');
  process.exit(appFails ? 1 : 0);
})().catch((err) => { console.error(err.message); process.exit(2); });
