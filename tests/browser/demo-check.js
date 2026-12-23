// Demo mode in a real browser, as a visitor uses it: only the one-click buttons, no passwords.
//   node tests/browser/demo-check.js [chrome|msedge]        (the app must run with DEMO_MODE=true)
require('dotenv').config({ quiet: true });
const { chromium } = require('playwright-core');

const BASE = process.env.LABLINK_URL || `http://localhost:${process.env.PORT || 3000}`; // LABLINK_URL to test a deployed site
const channel = process.argv[2] || 'chrome';
const PURPOSE = 'Demo check: made in a sandbox';
let failures = 0;
function report(ok, text) {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`);
}

(async () => {
  const browser = await chromium.launch({ channel });
  const errors = [];
  const newPage = async (width = 1280) => {
    const page = await (await browser.newContext({ reducedMotion: 'reduce', viewport: { width, height: 800 } })).newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    return page;
  };
  const enter = async (page, role) => {
    await page.goto(`${BASE}/login.html`, { waitUntil: 'networkidle' });
    await Promise.all([page.waitForURL(role === 'staff' ? /staff\.html$/ : /index\.html$/), page.click(`[data-demo=${role}]`)]);
  };
  const row = (page, body, id) => page.locator(`${body} tr`).filter({ has: page.locator('td:first-child', { hasText: new RegExp(`^#${id}$`) }) });
  const day = new Date(Date.now() + 20 * 864e5);
  const pad = (n) => String(n).padStart(2, '0');
  const at = (h) => `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T${h}:00`;

  const page = await newPage();
  await enter(page, 'student');
  await page.locator('#equipment-list > li:not(.skeleton)').first().waitFor();
  report(await page.locator('#equipment-list > li').count() === 8, '"Try as student" opens the catalog with 8 items');

  await page.goto(`${BASE}/equipment.html?id=2`, { waitUntil: 'networkidle' });
  await page.fill('#start_time', at('10'));
  await page.fill('#end_time', at('12'));
  await page.fill('#purpose', PURPOSE);
  const [answer] = await Promise.all([page.waitForResponse((r) => r.request().method() === 'POST'), page.click('#booking-form button[type=submit]')]);
  const { id } = await answer.json();
  report(answer.status() === 201, `the student books an item (#${id})`);

  await Promise.all([page.waitForURL(/staff\.html$/), page.click('#switch-role')]);
  // Switch back at once, while a slow approval is still on its way: it must not get lost.
  await page.route('**/status', async (route) => { await new Promise((r) => setTimeout(r, 800)); await route.continue(); });
  await row(page, '#requests-body', id).getByRole('button', { name: 'Approve' }).click();
  await Promise.all([page.waitForURL(/my-bookings\.html$/), page.click('#switch-role')]);
  const badge = (await row(page, '#bookings-body', id).locator('.badge').innerText()).trim();
  report(badge === 'Approved', `"Switch to staff", approve, "Switch to student": the student sees ${badge}`);

  const other = await newPage(375);
  await enter(other, 'staff');
  await other.locator('#requests-body tr').first().waitFor();
  report(!(await other.content()).includes(PURPOSE), 'another visitor does not see it');
  report(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the header with the switch button fits on a phone');

  await Promise.all([page.waitForURL(/login\.html$/), page.getByRole('button', { name: 'Log out' }).click()]);
  await enter(page, 'student');
  await page.goto(`${BASE}/my-bookings.html`, { waitUntil: 'networkidle' });
  report(await page.locator('#bookings-body tr').count() === 4 && !(await page.content()).includes(PURPOSE), 'after logging out it is gone, and the sample bookings are back');

  report(errors.length === 0, `no script errors${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await browser.close();
  console.log(`\n${failures ? `FAILED: ${failures}` : 'RESULT: the demo works and keeps nothing'}`);
  process.exit(failures ? 1 : 0);
})().catch((err) => { console.error(err.message); process.exit(2); });
