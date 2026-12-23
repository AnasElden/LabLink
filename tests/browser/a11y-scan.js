// Accessibility scan: runs axe-core (WCAG 2.1 A/AA rules) on every page of the running app.
//   npm start            (in another terminal, real PostgreSQL)
//   node tests/browser/a11y-scan.js [chrome|msedge]
// Logs in with the sample accounts from .env (passwords are never printed).
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');

const BASE = process.env.LABLINK_URL || `http://localhost:${process.env.PORT || 3000}`; // LABLINK_URL to test a deployed site
const channel = process.argv[2] || 'chrome';
const AXE = require.resolve('axe-core/axe.min.js');

const pages = [
  { name: 'landing', url: '/landing.html' },
  { name: 'catalog', url: '/index.html' },
  { name: 'equipment detail', url: '/equipment.html?id=1' },
  { name: 'equipment detail, day chosen', url: `/equipment.html?id=2&day=${new Date(Date.now() + 3 * 864e5).toLocaleDateString('sv')}` },
  { name: 'login', url: '/login.html' },
  { name: 'my bookings (student)', url: '/my-bookings.html', as: 'student' },
  { name: 'staff dashboard', url: '/staff.html', as: 'staff' },
  { name: 'manage equipment (staff)', url: '/manage-equipment.html', as: 'staff' }
];

async function login(context, who) {
  const email = who === 'staff' ? 'staff@lablink.test' : 'student@lablink.test';
  const password = who === 'staff' ? process.env.SEED_STAFF_PASSWORD : process.env.SEED_STUDENT_PASSWORD;
  const page = await context.newPage();
  await page.goto(`${BASE}/login.html`);
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', password);
  await Promise.all([page.waitForURL((u) => !u.pathname.endsWith('login.html')), page.click('button[type=submit]')]);
  await page.close();
}

async function main() {
  const browser = await chromium.launch({ channel });
  const lines = [`axe-core ${require('axe-core/package.json').version} | ${channel} ${browser.version()} | ${new Date().toISOString()}`, ''];
  let total = 0;
  for (const p of pages) {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    if (p.as) await login(context, p.as);
    const page = await context.newPage();
    await page.goto(BASE + p.url, { waitUntil: 'networkidle' });
    await page.addScriptTag({ path: AXE });
    const result = await page.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] }));
    total += result.violations.length;
    // axe cannot always work out the background (gradients, see-through header). Those land in
    // "incomplete" instead of "violations", so list them for a person to check (see D-05).
    const review = result.incomplete.filter((r) => r.id === 'color-contrast').flatMap((r) => r.nodes);
    lines.push(`${p.name} (${p.url}): ${result.violations.length} violation(s), ${result.passes.length} rules passed, ${review.length} contrast item(s) need manual review`);
    for (const n of review) {
      const d = n.any[0]?.data || {};
      lines.push(`  [review] ${n.target.join(' ')}  "${n.html.replace(/<[^>]+>/g, '').trim().slice(0, 40)}"  ${d.fgColor ? `fg ${d.fgColor}` : ''} ${d.bgColor ? `bg ${d.bgColor}` : ''} (${d.messageKey || 'unknown'})`);
    }
    for (const v of result.violations) {
      lines.push(`  [${v.impact}] ${v.id}: ${v.help}`);
      for (const n of v.nodes.slice(0, 5)) lines.push(`      ${n.target.join(' ')}  ${n.failureSummary.split('\n').slice(1).join(' ').trim()}`);
    }
    await context.close();
  }
  lines.push('', `TOTAL violations: ${total}`);
  await browser.close();
  const out = lines.join('\n');
  console.log(out);
  const file = process.env.A11Y_OUT;
  if (file) fs.writeFileSync(path.resolve(file), out + '\n');
  process.exit(total ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(2); });
