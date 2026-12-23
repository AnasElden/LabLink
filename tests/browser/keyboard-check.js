// Keyboard-only check: tabs through each page and records the focus order, checking that
// every focused element shows a visible focus indicator and that the skip link comes first.
// Then does the student journey (log in -> open an item -> reach the booking form) with keys only.
//   node tests/browser/keyboard-check.js [chrome|msedge]
require('dotenv').config({ quiet: true });
const fs = require('fs');
const { chromium } = require('playwright-core');

const BASE = process.env.LABLINK_URL || `http://localhost:${process.env.PORT || 3000}`; // LABLINK_URL to test a deployed site
const channel = process.argv[2] || 'chrome';
const MAX_TABS = 25;

function describeFocus() {
  const a = document.activeElement;
  if (!a || a === document.body) return null;
  // On a date/time input the last Tab stop is the browser's own calendar button (inside the input's
  // built-in shadow tree). The input then no longer matches :focus and the browser draws the ring itself.
  if (a.type === 'datetime-local' && !a.matches(':focus')) return { tag: 'calendar-button', label: a.id, visible: true };
  const cs = getComputedStyle(a);
  const ring = cs.boxShadow !== 'none' && !/^rgba\(0, 0, 0, 0\) 0px 0px 0px 0px$/.test(cs.boxShadow);
  const visible = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || ring;
  const label = (a.getAttribute('aria-label') || a.innerText || a.value || a.name || a.id || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  return { tag: a.tagName.toLowerCase(), label, visible };
}

async function tabThrough(page, url) {
  await page.goto(BASE + url, { waitUntil: 'networkidle' });
  const seen = [];
  for (let i = 0; i < MAX_TABS; i++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(60);
    const f = await page.evaluate(describeFocus);
    if (!f) break;
    seen.push(f);
  }
  return seen;
}

async function main() {
  const browser = await chromium.launch({ channel });
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  const out = [`Keyboard-only check | ${channel} ${browser.version()} | ${new Date().toISOString()}`, ''];
  let problems = 0;

  for (const url of ['/landing.html', '/index.html', '/equipment.html?id=1', '/login.html']) {
    const seen = await tabThrough(page, url);
    const hidden = seen.filter((f) => !f.visible);
    const skipFirst = /skip/i.test(seen[0]?.label || '');
    if (hidden.length || !skipFirst) problems++;
    out.push(`${url}: ${seen.length} stops in first ${MAX_TABS} Tabs, skip link first: ${skipFirst ? 'yes' : 'NO'}, without visible focus: ${hidden.length}`);
    out.push('   ' + seen.map((f) => `${f.tag}"${f.label}"${f.visible ? '' : '(!)'}`).join(' > '));
  }

  // Student journey with the keyboard only.
  out.push('', 'Journey (keys only):');
  await page.goto(`${BASE}/login.html`, { waitUntil: 'networkidle' });
  await page.focus('input[type=email]');
  await page.keyboard.type('student@lablink.test');
  await page.keyboard.press('Tab');
  await page.keyboard.type(process.env.SEED_STUDENT_PASSWORD || '');
  await Promise.all([page.waitForURL((u) => !u.pathname.endsWith('login.html')), page.keyboard.press('Enter')]);
  out.push(`  1. typed email, Tab, password, Enter -> landed on ${new URL(page.url()).pathname}`);

  await page.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  let onBox = false;
  for (let i = 0; i < 15 && !onBox; i++) {
    await page.keyboard.press('Tab');
    onBox = await page.evaluate(() => document.activeElement?.type === 'checkbox');
  }
  if (onBox) { await page.keyboard.press('Space'); await page.waitForLoadState('networkidle'); await page.waitForTimeout(400); }
  const listed = await page.$$eval('#equipment-list a[href*="equipment.html"]', (as) => as.length);
  out.push(`  2a. Tab to "available only", Space -> ${onBox ? `checked, ${listed} items listed` : 'CHECKBOX NOT REACHED'}`);
  if (!onBox) problems++;
  let reached = false;
  for (let i = 0; i < 40 && !reached; i++) {
    await page.keyboard.press('Tab');
    reached = await page.evaluate(() => /equipment\.html\?id=/.test(document.activeElement?.getAttribute('href') || ''));
  }
  if (reached) await Promise.all([page.waitForURL(/equipment\.html/), page.keyboard.press('Enter')]);
  out.push(`  2b. Tab to first equipment link, Enter -> ${reached ? new URL(page.url()).pathname + new URL(page.url()).search : 'NOT REACHED'}`);
  if (!reached) problems++;

  await page.waitForLoadState('networkidle');
  let submit = false;
  const fields = [];
  for (let i = 0; i < 60 && !submit; i++) { // the calendar has a button for each of 14 days
    await page.keyboard.press('Tab');
    const f = await page.evaluate(() => ({ tag: document.activeElement.tagName.toLowerCase(), type: document.activeElement.type, id: document.activeElement.id }));
    if (['input', 'textarea'].includes(f.tag)) fields.push(f.id || f.type);
    submit = f.tag === 'button' && f.type === 'submit';
  }
  out.push(`  3. booking form fields reached by Tab: ${fields.join(', ') || 'none'}; submit button reached: ${submit ? 'yes' : 'NO'}`);
  if (!submit) problems++;
  if (submit) {
    await page.keyboard.press('Enter'); // empty form -> server-side style errors shown, nothing saved
    await page.waitForTimeout(500);
    const errs = await page.$$eval('[aria-invalid=true]', (els) => els.map((e) => e.id));
    out.push(`  4. Enter on empty form -> fields marked aria-invalid: ${errs.join(', ') || 'none'}`);
  }

  out.push('', problems ? `PROBLEMS: ${problems}` : 'RESULT: all pages operable by keyboard, focus always visible');
  await browser.close();
  console.log(out.join('\n'));
  if (process.env.KB_OUT) fs.writeFileSync(process.env.KB_OUT, out.join('\n') + '\n');
  process.exit(problems ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
