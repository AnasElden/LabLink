# M4 quality evidence: accessibility

Run against the real app (`npm start`, PostgreSQL 16) on 6 Dec 2026, Windows 11.

| Check | Tool | Chrome 158 | Edge | File |
|---|---|---|---|---|
| WCAG 2.1 A/AA + best practice, 7 pages (landing, catalog, detail, login, My Bookings as student, staff dashboard and Manage Equipment as staff) | axe-core 4.14 via `tests/browser/a11y-scan.js` | 0 violations | 0 violations | `a11y-axe-chrome.txt`, `a11y-axe-edge.txt` |
| Same scan before fixes | | 2 violations (contrast, heading order) | | `a11y-axe-before-fix.txt` |
| Keyboard only: Tab order, skip link first, visible focus on every stop, student journey (log in, filter, open item, reach and submit the form) | `tests/browser/keyboard-check.js` | pass | pass | `keyboard-check-chrome.txt`, `keyboard-check-edge.txt` |

Re-run:

```
npm start
node tests/browser/a11y-scan.js chrome      # or msedge
node tests/browser/keyboard-check.js chrome
```

Notes
- Pages are scanned with `prefers-reduced-motion: reduce`, so reveal animations do not hide content from the scanner.
- In a date/time field the last Tab stop is the browser's own calendar button. Chrome draws its own focus ring on it
  (`keyboard-date-picker-focus.png`), so the script counts it as visible.
- Firefox is not installed on the test machine; see `docs/open-defects.md`.
- Automated scans find roughly a third of accessibility problems. A screen-reader pass (NVDA) has not been done yet.

Fixed during this step
- Landing testimonials: the avatar initials inherited the muted caption colour (1.5:1). Selector narrowed and
  backgrounds darkened so white initials reach 4.5:1.
- Landing hero: the equipment cards used `<h3>` straight after the `<h1>`. Added a hidden `<h2>Featured equipment</h2>`.
- D-03 (see `docs/defect-log.md`): booking form shown for an item under maintenance.

# M4 compatibility and regression (browser E2E)

`tests/browser/regression.js` drives the real app (PostgreSQL) in a real browser: J1 search/filters/empty state,
login error, role guards, J2 invalid form / valid booking / 409 overlap, stored HTML shown as text,
J3 reject with reason / approve / return, staff equipment add / edit / refused delete / delete, student cancel, D-03 maintenance item, logout,
375 px phone layout with no sideways scroll, and no console errors.

| Browser | Version | Result | File |
|---|---|---|---|
| Google Chrome | 158.0.8127.108 | 20/20 pass | `regression-chrome.txt` |
| Microsoft Edge | 158.0.4370.61 | 20/20 pass | `regression-edge.txt` |
| Firefox / Safari | not installed | not run | open item in `docs/open-defects.md` |
| Chrome, **live site** (Vercel) | 158.0.8127.108 | 20/20 pass | `regression-live-chrome.txt` |
| Edge, **live site** (Vercel) | 158.0.4370.61 | 20/20 pass | `regression-live-edge.txt` |

Live runs (7 Dec 2026) used `LABLINK_URL=https://lablink-nine-rho.vercel.app`. The first live run was
19/20: the J1 filter check counted cards a fixed 400 ms after typing, which was too short for a remote
server (the function was also in Washington while the database is in Frankfurt). The test now waits up to
8 s for the expected count, and the function runs in Frankfurt. The app was not changed. See `docs/deploy.md`.

First Chrome run was 15/16: the "invalid form" check waited for the top alert, but field errors from the
browser-side check appear under the field instead. The test was wrong, not the app; fixed the wait.

```
node tests/browser/regression.js chrome     # or msedge
```

Re-run on 7 Dec 2026 after adding the login limit: two checks failed only on repeated runs.
- "wrong password" used the same email every run, so from the 6th run the server (correctly) answered 429.
  The test now uses a new address per run.
- "logout" navigated while the app's own redirect to `login.html` was in flight (`net::ERR_ABORTED`).
  The test now waits for that redirect. Both were test faults; 4 consecutive runs then passed 16/16.

Equipment management added on 7 Dec 2026: the suite grew to 20 checks. It only edits and deletes an item it
creates itself during the run. (An earlier ad-hoc probe deleted the seed item Arduino Uno Kit, which had no
bookings in the local database; it was restored from `db/seed.sql` with the same id and data.)
Screenshots: `../ui/manage-equipment-desktop.png`, `../ui/manage-equipment-phone.png`.

D-05 (7 Dec 2026): the logged-out "Log in" link was white on the white header. axe listed it under
"incomplete" (background gradient), not as a violation, so the scan reported 0. The scan now prints every
contrast item axe cannot decide (`[review]` lines in `a11y-axe-*.txt`); these were checked on screenshots of
every page at 1280 px and 375 px. See `docs/defect-log.md` D-05.
