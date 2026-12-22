# LabLink security: threats and controls (M4)

Verified evidence for every row: [`evidence/security/`](../evidence/security/README.md) (requests, responses and
database checks against the running app). Tests named below are in `tests/api.test.js` unless stated.

Scope: the LabLink web app (Express API, static front end, PostgreSQL). Users: students and lab staff with
accounts created by the lab. Assets: accounts and sessions, booking records, staff decisions.

| # | Threat | Control in LabLink | Where | Evidence (test) |
|---|---|---|---|---|
| T1 | Student calls staff actions (approve, reject, return, manage equipment) or sees all bookings | Role checked on the server for every request: `requireLogin` (401) and `requireRole` (403) | `server/middleware/auth.js`, `routes/bookings.js` | api.test.js "J3: staff lists pending; student gets 403; anonymous gets 401", "J3: approve then return ..." |
| T2 | Student changes another student's booking (IDOR) | Cancel allowed only when `student_id` equals the session user | `routes/bookings.js` PATCH | "Student can cancel own pending booking but not someone else's" (403) |
| T3 | SQL injection through search, filters or ids | Parameterised queries only (`$1`); category whitelist; ids must be positive integers; LIKE wildcards escaped | `routes/equipment.js`, `validation.js` | "Security: SQL injection in search and ids is treated as plain data" |
| T4 | Stored XSS through booking purpose or reject reason | Data rendered with `textContent` / `el()` helper; the few `innerHTML` uses only insert whitelisted values (room names from a fixed table, category keys) | `public/js/ui.js`, `floor-map.js`, `art.js` | "Security: HTML in a booking purpose is stored and returned as plain text"; browser regression suite checks no script runs |
| T5 | Cross-site request forgery | Changing `/api` requests must be `application/json` (415 otherwise), which a plain cross-site form cannot send; cookie `SameSite=Lax` | `server/app.js` | "Malformed JSON is 400, non-JSON body is 415 ...", "Security: headers ...; cookie HttpOnly and SameSite=Lax" |
| T6 | Password guessing | Same message for wrong email and wrong password; 5 failed attempts per email + IP in 15 min -> 429 with `Retry-After`; success resets | `routes/auth.js`, `middleware/login-limit.js` | "Auth: wrong password is 401 with a generic message", "Security: 5 wrong passwords lock ...", `tests/login-limit.test.js` |
| T7 | Password leak from the database or API | bcrypt hashes (cost 10); hash never sent to the client; seed passwords come from `.env`, not the repo | `db/seed.js`, `routes/auth.js` | "Security: passwords are stored only as bcrypt hashes", "Auth: login response never includes the password hash" |
| T8 | Session theft or fixation | Session id regenerated at login; cookie `HttpOnly`, `SameSite=Lax`, `Secure` in production, 8 h lifetime; sessions stored server side (PostgreSQL); logout destroys the session | `server/app.js`, `routes/auth.js` | "Security: logout ends the session on the server", cookie test above |
| T9 | Double booking through a race (two requests at once) | Transaction + `SELECT ... FOR UPDATE` on the equipment row before the overlap check | `routes/bookings.js` | `evidence/validation/concurrency-real-postgres.txt` (5 rounds x 10 requests: one 201, nine 409) |
| T10 | Bad data written past the API | Database CHECK constraints (times, 7 days, purpose length, status) and foreign keys | `db/schema.sql` | `evidence/validation/db-constraints-real-postgres.txt` |
| T11 | Clickjacking, MIME sniffing, info leaks | `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, no `X-Powered-By`; errors return a generic 500 message, details only in the server log | `server/app.js` | "Security: headers on every response ..." |
| T12 | Large or malformed bodies | JSON body limit 10 kB (413); bad JSON is 400 | `server/app.js` | "Malformed JSON is 400 ..." |
| T13 | Secrets in the repository | `.env` gitignored; `.env.example` holds placeholders only | `.gitignore` | `git ls-files` shows no `.env` |
| T14 | Demo mode reaches a real lab: it gives everyone staff access, and each reset deletes all bookings | Off by default. Needs `DEMO_MODE=true` **and** a database marked as a demo; `db:setup` only marks one that has no bookings, and otherwise stops with an error. Without both, the demo routes answer 404. With `DEMO_DATABASE` the app works in a separate database, so the lab's own data is out of reach | `server/demo.js`, `server/db.js`, `db/setup.js` | `tests/demo.test.js` "Demo: off unless ...", "Demo: a database that already has bookings is refused ...", "Demo: with DEMO_DATABASE ..." |

## Known limits (accepted for this project, listed in docs/open-defects.md)

- The login limiter is kept in memory: it resets on restart and is per process. With more than one server
  instance it should move to PostgreSQL or Redis.
- No Content-Security-Policy header yet. The landing page uses an inline module script and an importmap,
  so a CSP needs hashes or moving that script to a file.
- The overlap rule relies on the row lock in the API. A PostgreSQL exclusion constraint (`btree_gist`)
  would also stop overlaps written directly into the database.
- In demo mode every visitor shares the same two accounts and can change what others see until the next reset
  (30 minutes without use, or once a day). The login page says so and asks visitors not to enter personal details.
- No account lockout notification, password reset, or audit log beyond `decided_by` / `decided_at`.
