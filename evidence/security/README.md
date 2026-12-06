# Security evidence

Each control in [`docs/security.md`](../../docs/security.md) verified against the running app
(`npm start`, PostgreSQL 16, 7 Dec 2026) by `tests/pg/security-evidence.js`. Requests are shown with
`>`, responses with `<`, stored rows with `=`, and every expectation as `PASS`/`FAIL`.
Passwords appear as `<password>`, session cookies as `<session id>`; hashes are shown only as a prefix.
The recorder refuses to write a file that still contains a secret value.

| Threat | Control verified | File | Checks |
|---|---|---|---|
| T1 role misuse | 401/403 matrix over every protected route (anonymous, student, staff) | `01-access-control.txt` | 19 pass |
| T2 IDOR | Another student cannot cancel or see someone else's booking | `01-access-control.txt` | (included) |
| T3 SQL injection | Payloads in search, id, category and login are data; table counts unchanged | `02-injection-and-xss.txt` | 11 pass |
| T4 stored XSS | Script/HTML payload stored and returned as JSON text; browser renders it as text | `02-injection-and-xss.txt`, `../quality/regression-*.txt` | (included) |
| T5 CSRF | Form-style bodies (urlencoded, multipart, text/plain) refused with 415 even with a valid staff cookie; SameSite=Lax | `03-csrf.txt` | 7 pass |
| T6 password guessing | 5 wrong passwords -> 429 + Retry-After; other accounts unaffected | `04-login-limit-and-passwords.txt` | 10 pass |
| T7 password storage | bcrypt cost 10 (`$2b$10$`, 60 chars), no plaintext, no hash in responses | `04-login-limit-and-passwords.txt` | (included) |
| T8 sessions | New session id per login, expiry, logout destroys the session (`../http/02-auth.txt`); Secure in production (`docs/deploy.md`) | `05-session-headers-limits.txt` | 9 pass |
| T9 double booking race | 10 simultaneous requests -> one 201, nine 409 | `../validation/concurrency-real-postgres.txt` | 5 rounds pass |
| T10 bad data past the API | Database CHECK and foreign-key constraints | `../validation/db-constraints-real-postgres.txt` | 7 pass |
| T11 headers / info leaks | nosniff, DENY framing, Referrer-Policy, no X-Powered-By, no stack traces | `05-session-headers-limits.txt` | (included) |
| T12 large / malformed bodies | 413 over 10 kB, 400 for malformed JSON | `05-session-headers-limits.txt` | (included) |
| T13 secrets in the repo | `.env` not tracked and gitignored; no real secret value in any tracked file or anywhere in git history | `06-secrets-in-repo.txt` | pass |

Re-run (server running): `node tests/pg/security-evidence.js`

Found while building this folder: the first version of the recorder printed SQL parameters unmasked,
so one generated file contained the two sample-account passwords. It was caught by a scan before any
commit; the recorder now masks parameters and refuses to write any file containing a secret.
