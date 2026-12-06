# Defect Log

## D-01: Equipment detail facts stack instead of label/value columns (M2)

**Found:** 6 Dec 2026, during the M1 phone-width check of `equipment.html`.

**Symptom:** On the equipment detail page, "Category", "Location" and "Description" each sit on their own line above their value. On the catalog cards the same facts show as two columns (label left, value right).

**Evidence before:** `evidence/ui/defect-01-detail-dl-before.jpg`

**Diagnosis:**
1. In DevTools the detail `<dl>` had `display: block`, while the catalog card `<dl>` had `display: grid`.
2. The grid rule in `public/css/styles.css` is `.equipment-card dl { display: grid; ... }`, a descendant selector: it only matches a `<dl>` *inside* an element with class `equipment-card`.
3. On the detail page the class was put on the `<dl>` itself (`<dl class="equipment-card">`), so the selector never matched. The browser default (`display: block`, `dd` indented) was used instead.

**Root cause:** class used on the wrong element; the CSS selector and the markup did not agree.

**Fix:** gave the detail list its own class `meta-list` and added it to the same rules:
`.equipment-card dl, .meta-list { display: grid; grid-template-columns: auto 1fr; ... }`

**Evidence after:** `evidence/ui/defect-01-detail-dl-after.jpg`. Computed style of `.meta-list` is now `display: grid` with two columns.

**Regression check:** catalog cards on `index.html` still show the same two-column facts at 375 px and 1440 px.

## D-03: Booking form offered for an item under maintenance (M4)

**Found:** 6 Dec 2026, by the keyboard-only journey in `tests/browser/keyboard-check.js`. The first equipment link in the catalog is the Analog Oscilloscope (under maintenance), and the script reached and submitted its booking form.

**Symptom:** `equipment.html?id=4` shows the "Under maintenance" badge and, next to it, a working booking form. A student can fill it in and only learns after submitting that the request is refused (409).

**Evidence before:** `evidence/quality/keyboard-before-D03.txt`

**Diagnosis:** the server rule exists (`server/routes/bookings.js`, `under_maintenance` -> 409, covered by the API test "J2: item under maintenance is 409"). In `public/js/booking-form.js` the form is hidden only for staff users and for a load error; `renderEquipment()` never looked at `eq.status`.

**Root cause:** the front end did not mirror a server-side business rule.

**Fix:** `renderEquipment()` hides the form and shows "This item is under maintenance and cannot be booked right now." when `eq.status === 'maintenance'`. The server check stays, since the front end can be bypassed.

**Evidence after:** `evidence/ui/defect-03-maintenance-after.png`; keyboard journey now ticks "available only" and books an available item.

**Regression check:** axe scan of the detail page still 0 violations; available items still show the form (keyboard journey step 3).

## D-02: Restart "proof" that did not prove a restart (insufficient evidence, M3 -> M4)

**Found:** 6 Dec 2026, while collecting the M3 persistence evidence.

**Claim being tested:** "booking #1 survives a server restart, because it is stored in PostgreSQL."

**First evidence (insufficient):** the server was stopped through the tool that had started `npm start`,
then started again, and `/health` answered and booking #1 was still listed. This looked like a pass.

**Why it was not enough:**
1. `/health` returned `{"ok":true}` with nothing that identifies the process, so an answer after the
   "restart" could come from the old process just as well as from a new one.
2. A check showed `/health` still answering *between* the stop and the start. On Windows, stopping
   `npm start` from a parent tool ended `npm` but left its `node` child (PID 14912) running on port 3000.
3. So the data was never reloaded from the database: the old process (and its memory) answered the whole time.
   The result could not tell "data is persisted" apart from "nothing was restarted".

**What the evidence needed:** proof that the process changed. Port owner and PID from `netstat -ano`,
the process killed by PID, `/health` confirmed down, then a new PID answering.

**Diagnosis steps:** `netstat -ano | findstr :3000` showed the listener PID; `taskkill /PID 14912 /F`;
`/health` no longer answered (`evidence/validation/persistence-2-server-stopped.txt`); started again and
re-ran `tests/persistence-check.js verify 1` (`persistence-3-after-restart.txt`).

**Root cause:** evidence that could not fail. The check had no way to show which process answered.

**Fix (process and code):**
- `server/index.js` logs the PID and start time; `/health` returns `startedAt` (and `pid` outside production).
- Restart procedure in `evidence/validation/persistence-README.md`: confirm `/health` is down before starting again.

**Evidence after:** `evidence/validation/restart-proof-with-pid.txt` (PID 37984 stopped, PID 43996 answering, new `startedAt`).

**Lesson for the report:** a passing check only counts if it would have failed when the claim is false.

## N-01: "Logged out right after login" in production mode (investigated, not a defect)

**Seen:** 7 Dec 2026, during the production rehearsal. A quick script logged in and immediately called
`/api/me`; once in three runs the answer was 401 (logged out), and the next call was 200.

**First (wrong) diagnosis:** express-session replies before the PostgreSQL session store has saved the
new session. A fix (`req.session.save()` before replying) was written, but not committed, because the
explanation had not been checked.

**Check:** express-session 1.19 (`node_modules/express-session/index.js`, `writetop`) sends all but the
**last byte** of the reply and holds that byte until the store has saved. A client that waits for the whole
reply cannot get ahead of the save. The quick script only read the headers (`r.headers.get(...)`) and fired
the next request before the body was complete.

**Evidence:** `tests/pg/session-race-check.js`, 200 rounds per mode, on the production-mode server and on `npm start`:

| Client | Logged out on next request |
|---|---|
| reads the full reply (as `public/js/api.js` does with `await res.text()`) | 0/200 and 0/200 |
| headers only (the quick script) | 3/200 and 4/200 |

Files: `evidence/validation/n01-session-check-production.txt`, `n01-session-check-dev.txt`.

**Outcome:** no change to the app. The fault was in the test client. The "fix" was reverted before commit.
Same lesson as D-02: test the explanation before trusting it, and make sure the check imitates the real client.

## D-05: "Log in" link invisible in the header when logged out (M5)

**Found:** 7 Dec 2026, while taking screenshots for the report. On the catalog and equipment pages the
logged-out "Log in" link was white text on the white glass header.

**Evidence before:** `evidence/ui/defect-05-login-link-before.png`

**Diagnosis:**
1. Computed style of the link: `color: rgb(255,255,255)` on a header of `rgba(255,255,255,.72)`.
2. The colour came from an inline style set in `renderUserBox()` (`public/js/session.js`): `a.style.color = '#fff'`,
   left over from the first, dark header. The redesign changed the header to light but not this line.
   The landing page was unaffected because its header is static HTML.
3. Why the axe scan (0 violations) did not catch it: axe could not determine the background behind the
   see-through header (`messageKey: bgGradient`) and put the link under **incomplete / needs review**, not
   violations. `tests/browser/a11y-scan.js` only reported violations.

**Root cause:** a hard-coded inline colour from an earlier design; the check that should have caught it
silently skipped it.

**Fix:** the link now uses the shared `button` style (white on ink, 18:1). The scan now lists every
`color-contrast` item axe could not decide, so a person reviews them (landing page: 71, mostly text on
gradients; all checked on screenshots).

**Evidence after:** `evidence/ui/defect-05-login-link-after.png`, `defect-05-login-link-after-phone.png`.

## Test-script defects found in M5 (no effect on the app)

- **Concurrency check clean-up never ran.** `tests/pg/concurrency-check.js` cancelled `w.id` instead of
  `w.body.id`, so each clean-up request went to `/api/bookings/undefined/status` (400) and its status was never
  checked. Found because the "winning" test bookings still appeared as Pending in the staff screenshot. Fixed,
  and the script now fails if a clean-up request does not return 200. The leftover bookings were cancelled
  (or, for one, returned) through the API.
- **Row lookup by substring.** `tests/browser/regression.js` found table rows with `hasText: '#7'`, which also
  matches `#70`-`#79`, so on a database with many bookings it could act on the wrong row (one leftover test
  booking had been approved this way). Rows are now matched on the exact ID cell.
