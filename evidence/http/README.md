# HTTP evidence

Real requests against the running app (`npm start`, PostgreSQL 16, 7 Dec 2026), recorded by
`tests/pg/http-evidence.js`. Each file shows the request (`>`), the response status, key headers and
body (`<`), and, after every change, the stored database row (`= ...`). Each expectation is marked
`PASS`/`FAIL`. Passwords are written as `<password>` and session cookies as `<session id>`.

| File | Journey / topic | Checks |
|---|---|---|
| `01-j1-browse.txt` | J1 list, search, filter, details, 400/404 | 8 pass |
| `02-auth.txt` | Login 400/401/200, same message for wrong email and password, `/api/me`, logout destroys session | 7 pass |
| `03-j2-booking.txt` | J2 create: 400 field errors (no row added), 401, 403, 201 + stored row, 409 overlap (no row added), touching edge 201, maintenance 409 | 10 pass |
| `04-j3-review.txt` | J3: 401/403, reject needs a reason, stored decision (status, reason, staff, time), invalid transition 400, approve, return | 14 pass |
| `05-equipment-crud.txt` | Equipment create 201, update 200, delete 204 + row gone, delete refused 409 for an item with bookings | 10 pass |
| `06-controlled-errors.txt` | Malformed JSON 400, non-JSON 415, body over 10 kB 413, unknown route 404, health 200 | 5 pass |

Re-run (server running): `node tests/pg/http-evidence.js`

The script creates a few bookings at random times 200-400 days ahead and leaves them Cancelled,
Rejected or Returned; the equipment item it creates is deleted again.
