# Open defects, limits and next actions (end of M4, 7 Dec 2026)

Fixed in M4: D-03 (booking form for maintenance items), landing contrast and heading order (axe),
D-02 evidence gap (PID in log and `/health`). Full list in `docs/defect-log.md`.

## Open items

| ID | Area | Item | Impact | Next action | Owner |
|---|---|---|---|---|---|
| O-01 | Compatibility | Firefox and Safari not tested (not installed on the test machine) | Layout or date-input differences may go unseen | Run `tests/browser/regression.js` with Playwright Firefox/WebKit, or test by hand on another machine | Kareem |
| O-02 | Accessibility | No screen-reader pass (NVDA) yet; axe finds only part of the issues | Announcements of alerts and status badges unverified | NVDA pass of login, booking and staff reject flow | Anas |
| O-03 | Security | No Content-Security-Policy header (landing uses an inline module script and importmap) | Less defence in depth against XSS | Move the inline script to a file, then add a strict CSP | Anas |
| O-04 | Security | Login limiter is in memory: resets on restart, per process | Weaker on several instances; on Vercel each serverless instance keeps its own count | Store attempts in PostgreSQL if deployed with more than one instance | Anas |
| O-05 | Data integrity | Overlap rule relies on the API row lock; no database-level exclusion constraint | A direct SQL insert could create an overlap | `btree_gist` exclusion constraint on `(equipment_id, tstzrange(start,end))` for Pending/Approved | Kareem |
| O-06 | Usability | Times shown in the browser's local time zone without a label | Confusing if someone views from another time zone | Show "Cairo time" or the UTC offset next to times | Kareem |
| O-07 | Testing | Browser checks need a running server and are not in `npm test` | Easy to forget before a release | Add a CI job (GitHub Actions with PostgreSQL service) running API tests and the E2E suite | Anas |
| O-08 | Feature gap | No password reset, no email notice on approve/reject | Students must check My Bookings themselves | Out of course scope; list as future work | — |

## Next actions (M5)

1. Choose the hosting platform and deploy (env vars, managed PostgreSQL with SSL, `NODE_ENV=production`).
2. Run the regression suite against the deployed URL.
3. Final report, demo script and presentation; tag the release.
