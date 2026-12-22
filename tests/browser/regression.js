// End-to-end regression suite: drives the real app (npm start + PostgreSQL) in a real browser.
// Covers J1, J2 (incl. the 409 rule), J3, role guards, stored-HTML safety and phone layout.
//   node tests/browser/regression.js [chrome|msedge]
// Creates a few bookings far in the future with random times; they end Rejected or Returned.
require('dotenv').config({ quiet: true });
const fs = require('fs');
const { chromium } = require('playwright-core');

const BASE = process.env.LABLINK_URL || `http://localhost:${process.env.PORT || 3000}`; // LABLINK_URL to test a deployed site
const channel = process.argv[2] || 'chrome';
const results = [];
let browser;

async function check(name, fn) {
  const t = Date.now();
  try { await fn(); results.push({ name, ok: true, ms: Date.now() - t }); }
  catch (err) { results.push({ name, ok: false, ms: Date.now() - t, err: err.message.split('\n')[0] }); }
}
function expect(cond, msg) { if (!cond) throw new Error(msg); }

async function newPage(opts = {}) {
  const context = await browser.newContext({ reducedMotion: 'reduce', ...opts });
  const page = await context.newPage();
  page.on('dialog', (d) => d.accept()); // confirm() for cancel
  return page;
}

async function login(page, who) {
  await page.goto(`${BASE}/login.html`);
  await page.fill('#email', `${who}@lablink.test`);
  await page.fill('#password', who === 'staff' ? process.env.SEED_STAFF_PASSWORD : process.env.SEED_STUDENT_PASSWORD);
  await Promise.all([page.waitForURL((u) => !u.pathname.endsWith('login.html')), page.click('button[type=submit]')]);
}

// Row whose first cell is exactly "#<id>". (hasText: '#7' would also match #70-#79.)
const rowById = (page, tbody, id) => page.locator(`${tbody} tr`).filter({ has: page.locator('td:first-child', { hasText: new RegExp(`^#${id}$`) }) });

const pad = (n) => String(n).padStart(2, '0');
const localInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

async function book(page, equipmentId, start, end, purpose, { expectFieldError = false } = {}) {
  await page.goto(`${BASE}/equipment.html?id=${equipmentId}`, { waitUntil: 'networkidle' });
  await page.fill('#start_time', localInput(start));
  await page.fill('#end_time', localInput(end));
  await page.fill('#purpose', purpose);
  await page.click('#booking-form button[type=submit]');
  if (expectFieldError) { await page.waitForSelector('#booking-form [aria-invalid=true]'); return page.textContent('#form-alert'); }
  await page.waitForFunction(() => document.getElementById('form-alert').textContent.trim() !== '');
  return page.textContent('#form-alert');
}

async function main() {
  browser = await chromium.launch({ channel });
  const started = new Date();
  // A random free slot about 60-160 days ahead, so repeated runs do not collide.
  const slot = new Date(Date.now() + (60 + Math.floor(Math.random() * 100)) * 24 * 3600e3);
  slot.setHours(9 + Math.floor(Math.random() * 6), 0, 0, 0);
  const plus = (h) => new Date(slot.getTime() + h * 3600e3);
  const ids = {};

  // ---------- J1 ----------
  await check('J1: catalog lists all 8 items with status badges', async () => {
    const page = await newPage();
    await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
    const n = await page.locator('#equipment-list > li').count();
    expect(n === 8, `expected 8 cards, got ${n}`);
    expect(await page.locator('#equipment-list .badge').count() === 8, 'every card has a badge');
    await page.context().close();
  });

  await check('J1: search, category filter, available-only, and empty state', async () => {
    const page = await newPage();
    await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
    const count = async () => { await page.waitForLoadState('networkidle'); await page.waitForTimeout(400); return page.locator('#equipment-list > li').count(); };
    // Waits until the list shows n cards (a deployed site answers more slowly than localhost).
    const reaches = (n) => page.waitForFunction((k) => document.querySelectorAll('#equipment-list > li').length === k, n, { timeout: 8000 })
      .then(() => true, () => false);
    await page.fill('#search', 'arduino');
    expect(await reaches(2), `search "arduino" -> 2 (got ${await count()})`);
    await page.fill('#search', '');
    expect(await reaches(8), `clearing the search shows all 8 again (got ${await count()})`);
    await page.selectOption('#category', 'sensors');
    expect(await reaches(2), `category sensors -> 2 (got ${await count()})`);
    await page.selectOption('#category', '');
    expect(await reaches(8), `clearing the category shows all 8 again (got ${await count()})`);
    await page.check('#available');
    await page.waitForFunction(() => document.querySelectorAll('#equipment-list > li').length < 8, null, { timeout: 8000 }).catch(() => {});
    const avail = await count();
    expect(avail >= 1 && avail <= 7, `available only hides the maintenance item (got ${avail})`);
    await page.uncheck('#available');
    await page.fill('#search', 'zzz-no-such-item');
    const empty = await page.waitForSelector('#empty-state', { state: 'visible', timeout: 8000 }).then(() => true, () => false);
    expect(empty, 'empty state shown');
    await page.context().close();
  });

  // ---------- Auth ----------
  await check('Auth: wrong password shows a generic error and stays on login', async () => {
    const page = await newPage();
    await page.goto(`${BASE}/login.html`);
    // A new address each run: 5 failures for one address would (correctly) trigger the 429 login limit.
    await page.fill('#email', `nobody-${Date.now()}@lablink.test`);
    await page.fill('#password', 'not-the-password');
    await page.click('button[type=submit]');
    await page.waitForFunction(() => document.querySelector('.alert')?.textContent.includes('incorrect'));
    expect(page.url().endsWith('login.html'), 'still on login page');
    await page.context().close();
  });

  // Works on both kinds of server: with demo mode on, and with it off (the normal set-up).
  await check('Demo mode: one-click login for both roles when on, no demo buttons when off', async () => {
    const page = await newPage();
    const { enabled } = await (await page.request.get(`${BASE}/api/demo`)).json();
    await page.goto(`${BASE}/login.html`, { waitUntil: 'networkidle' });
    expect(await page.isVisible('#demo-panel') === enabled, `demo mode is ${enabled ? 'on' : 'off'}, so the buttons should be ${enabled ? 'visible' : 'hidden'}`);
    expect(await page.isVisible('#accounts-hint') === !enabled, 'the sample accounts note shows only without demo mode');
    if (enabled) {
      await Promise.all([page.waitForURL(/index\.html$/), page.click('[data-demo=student]')]);
      expect((await page.textContent('header')).includes('Sample Student'), 'logged in as the student');
      // Back to the login page to try the other role, as a visitor would.
      await page.goBack({ waitUntil: 'networkidle' });
      expect(await page.isEnabled('[data-demo=staff]'), 'the buttons work again after going back');
      await Promise.all([page.waitForURL(/staff\.html$/), page.click('[data-demo=staff]')]);
      await page.waitForSelector('#requests-body tr');
    }
    await page.context().close();
  });

  await check('Role guard: anonymous My Bookings -> login; student on staff page -> catalog', async () => {
    const page = await newPage();
    await page.goto(`${BASE}/my-bookings.html`);
    await page.waitForURL(/login\.html\?next=my-bookings\.html/);
    await login(page, 'student');
    await page.goto(`${BASE}/staff.html`);
    await page.waitForURL(/index\.html/);
    await page.context().close();
  });

  // ---------- J2 ----------
  const student = await newPage();
  await login(student, 'student');

  await check('J2: invalid form (end before start) shows field error, nothing sent', async () => {
    await book(student, 6, plus(3), plus(1), 'Testing an invalid slot', { expectFieldError: true });
    expect(await student.getAttribute('#end_time', 'aria-invalid') === 'true', 'end_time marked invalid');
    expect((await student.textContent('#end_time-error')).trim() !== '', 'error text under the field');
    expect(!/Booking #\d+ sent/.test(await student.textContent('#form-alert')), 'nothing sent');
  });

  await check('J2: valid booking -> success message and Pending in My Bookings', async () => {
    const msg = await book(student, 6, plus(0), plus(2), 'Regression suite: valid booking');
    const m = msg.match(/Booking #(\d+) sent/);
    expect(m, `got "${msg}"`);
    ids.reject = Number(m[1]);
    await student.goto(`${BASE}/my-bookings.html`, { waitUntil: 'networkidle' });
    const row = rowById(student, '#bookings-body', ids.reject);
    expect(await row.count() === 1, 'row present');
    expect((await row.textContent()).includes('Pending'), 'status Pending');
  });

  await check('J2 business rule: overlapping request is refused (409 message shown)', async () => {
    const other = await newPage();
    await login(other, 'student2');
    const msg = await book(other, 6, plus(1), plus(3), 'Regression suite: overlapping booking');
    expect(/already has a pending booking/i.test(msg), `got "${msg}"`);
    await other.context().close();
  });

  await check('Stored HTML in purpose is shown as text and never runs', async () => {
    const msg = await book(student, 6, plus(5), plus(6), '<img src=x onerror="window.__xss=1"> scope probe');
    ids.approve = Number(msg.match(/Booking #(\d+)/)[1]);
  });

  // ---------- J3 ----------
  const staff = await newPage();
  await login(staff, 'staff');
  await staff.goto(`${BASE}/staff.html`, { waitUntil: 'networkidle' });

  await check('(cont.) staff view: payload text visible, no <img> injected, no script ran', async () => {
    const row = rowById(staff, '#requests-body', ids.approve);
    expect((await row.textContent()).includes('<img src=x onerror='), 'shown as literal text');
    expect(await row.locator('img').count() === 0, 'no img element created');
    expect(await staff.evaluate(() => window.__xss) === undefined, 'onerror never ran');
  });

  await check('J3: staff rejects with a reason; student sees Rejected and the reason', async () => {
    const row = rowById(staff, '#requests-body', ids.reject);
    await row.getByRole('button', { name: 'Reject' }).click();
    await staff.click('#reject-form button[type=submit]');
    expect(await staff.textContent('#reject_reason-error') !== '', 'empty reason refused');
    await staff.fill('#reject_reason', 'Needed for a scheduled exam');
    await staff.click('#reject-form button[type=submit]');
    await staff.waitForFunction((id) => ![...document.querySelectorAll('#requests-body tr')].some((tr) => tr.cells[0].textContent.trim() === `#${id}`), ids.reject);
    await student.goto(`${BASE}/my-bookings.html`, { waitUntil: 'networkidle' });
    const text = await rowById(student, '#bookings-body', ids.reject).textContent();
    expect(text.includes('Rejected') && text.includes('Needed for a scheduled exam'), `row: ${text}`);
  });

  await check('J3: approve, then mark returned', async () => {
    await staff.goto(`${BASE}/staff.html`, { waitUntil: 'networkidle' });
    await rowById(staff, '#requests-body', ids.approve).getByRole('button', { name: 'Approve' }).click();
    await staff.waitForLoadState('networkidle');
    await staff.click('.tabs button[data-status=Approved]');
    const row = rowById(staff, '#requests-body', ids.approve);
    await row.waitFor();
    await row.getByRole('button', { name: 'Mark returned' }).click();
    await staff.click('.tabs button[data-status=Returned]');
    await rowById(staff, '#requests-body', ids.approve).waitFor();
  });

  // ---------- Staff equipment management (only touches items this run creates) ----------
  const itemName = `E2E item ${Date.now()}`;
  await check('Equipment: staff adds an item; empty form shows field errors first', async () => {
    await staff.goto(`${BASE}/manage-equipment.html`, { waitUntil: 'networkidle' });
    await staff.click('#save-button');
    const invalid = await staff.$$eval('#item-form [aria-invalid=true]', (els) => els.map((e) => e.id));
    expect(invalid.join() === 'name,category,lab_location', `invalid: ${invalid}`);
    await staff.fill('#name', itemName);
    await staff.selectOption('#category', 'sensors');
    await staff.fill('#lab_location', 'Lab C010');
    await staff.fill('#description', 'Created by the regression suite');
    await staff.click('#save-button');
    await staff.waitForFunction(() => document.getElementById('page-alert').textContent.includes('was added'));
    // The message shows before the refreshed list arrives, so wait for the row itself.
    await staff.locator('#items-body tr', { hasText: itemName }).waitFor({ timeout: 5000 });
    const catalog = await newPage();
    await catalog.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
    expect(await catalog.locator('#equipment-list', { hasText: itemName }).count() === 1, 'visible in the public catalog');
    await catalog.context().close();
  });

  await check('Equipment: staff edits the item and marks it under maintenance', async () => {
    await staff.locator('#items-body tr', { hasText: itemName }).getByRole('button', { name: /^Edit/ }).click();
    expect((await staff.textContent('#form-heading')).startsWith('Edit'), 'form switched to edit mode');
    await staff.fill('#lab_location', 'Media Lab');
    await staff.check('#under_maintenance');
    await staff.click('#save-button');
    await staff.waitForFunction(() => document.getElementById('page-alert').textContent.includes('was updated'));
    // Wait for the refreshed row (the message can show before the list reloads).
    await staff.locator('#items-body tr', { hasText: itemName }).filter({ hasText: 'Media Lab' }).filter({ hasText: /maintenance/i }).waitFor({ timeout: 5000 });
  });

  await check('Equipment delete rule: item with bookings is refused and kept', async () => {
    await staff.locator('#items-body tr', { hasText: 'Temperature Sensor Pack' }).getByRole('button', { name: /^Delete/ }).click();
    await staff.click('#delete-confirm');
    await staff.waitForFunction(() => /cannot be deleted|pending or approved/.test(document.getElementById('page-alert').textContent));
    expect(await staff.locator('#items-body tr', { hasText: 'Temperature Sensor Pack' }).count() === 1, 'still listed');
  });

  await check('Equipment: never-booked item is deleted after confirming; Keep it cancels', async () => {
    const row = () => staff.locator('#items-body tr', { hasText: itemName });
    await row().getByRole('button', { name: /^Delete/ }).click();
    await staff.getByRole('button', { name: 'Keep it' }).click();
    expect(await row().count() === 1, 'kept after Keep it');
    await row().getByRole('button', { name: /^Delete/ }).click();
    await staff.click('#delete-confirm');
    await staff.waitForFunction(() => document.getElementById('page-alert').textContent.includes('was deleted'));
    await row().waitFor({ state: 'detached', timeout: 5000 }); // row gone once the list reloads
  });

  await check('Student can cancel own Pending booking from My Bookings', async () => {
    const msg = await book(student, 6, plus(10), plus(11), 'Regression suite: to be cancelled');
    const id = Number(msg.match(/Booking #(\d+)/)[1]);
    await student.goto(`${BASE}/my-bookings.html`, { waitUntil: 'networkidle' });
    const row = rowById(student, '#bookings-body', id);
    await row.getByRole('button', { name: 'Cancel' }).click();
    await student.waitForFunction((i) => [...document.querySelectorAll('#bookings-body tr')].find((tr) => tr.cells[0].textContent.trim() === `#${i}`)?.textContent.includes('Cancelled'), id);
  });

  await check('Maintenance item shows no booking form (D-03)', async () => {
    await student.goto(`${BASE}/equipment.html?id=4`, { waitUntil: 'networkidle' });
    expect(await student.isHidden('#booking-form'), 'form hidden');
  });

  await check('Logout returns to a logged-out state', async () => {
    await student.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
    // Logout sends the user to login.html itself; wait for that before navigating again.
    await Promise.all([student.waitForURL(/login\.html$/), student.getByRole('button', { name: /log out/i }).click()]);
    await student.goto(`${BASE}/my-bookings.html`);
    await student.waitForURL(/login\.html/);
  });

  // ---------- Layout ----------
  await check('Phone width 375 px: no page scrolls sideways', async () => {
    const page = await newPage({ viewport: { width: 375, height: 800 }, isMobile: true, hasTouch: true });
    await login(page, 'student');
    const wide = [];
    for (const url of ['/landing.html', '/index.html', '/equipment.html?id=1', '/my-bookings.html', '/login.html']) {
      await page.goto(BASE + url, { waitUntil: 'networkidle' });
      const w = await page.evaluate(() => document.documentElement.scrollWidth);
      if (w > 375) wide.push(`${url}=${w}px`);
    }
    expect(wide.length === 0, `too wide: ${wide.join(', ')}`);
    await page.context().close();
  });

  await check('No console errors on any page', async () => {
    const page = await newPage();
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`${page.url()}: ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
    for (const url of ['/landing.html', '/index.html', '/equipment.html?id=2', '/login.html']) await page.goto(BASE + url, { waitUntil: 'networkidle' });
    expect(errors.length === 0, errors.join(' | '));
    await page.context().close();
  });

  const version = browser.version();
  await browser.close();
  const pass = results.filter((r) => r.ok).length;
  const lines = [`LabLink browser regression | ${channel} ${version} | ${started.toISOString()} | slot base ${slot.toISOString()}`, '',
    ...results.map((r) => `${r.ok ? 'PASS' : 'FAIL'}  ${r.name} (${r.ms} ms)${r.ok ? '' : `\n        ${r.err}`}`),
    '', `${pass}/${results.length} passed`];
  console.log(lines.join('\n'));
  if (process.env.E2E_OUT) fs.writeFileSync(process.env.E2E_OUT, lines.join('\n') + '\n');
  process.exit(pass === results.length ? 0 : 1);
}

main().catch(async (err) => { console.error(err); if (browser) await browser.close(); process.exit(2); });
