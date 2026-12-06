# Persistence proof (M3)

Run on 6 Dec 2026 against PostgreSQL 16 on localhost with `npm start` (no in-memory store).

| Step | Time (UTC) | File |
|---|---|---|
| 1. Student logs in and creates booking #1 via `POST /api/bookings` (201); row read from the `bookings` table | 22:17:11 | `persistence-1-before-restart.txt` |
| 2. Node server process stopped; `/health` no longer answers | 22:17:28 | `persistence-2-server-stopped.txt` |
| 3. Server started again; same row read from the database; `GET /api/bookings/mine` still returns booking #1 (Pending) | 22:17:32 | `persistence-3-after-restart.txt` |
| 4. My Bookings in the browser after the restart shows booking #1, Pending (times shown in local time, UTC+2) | 7 Dec, after restart | `../ui/persistence-my-bookings-after-restart.jpg` |

Reproduce:

```bash
npm start                                   # terminal 1
node tests/persistence-check.js create      # terminal 2: note the booking id
# stop the server (Ctrl+C), start it again with npm start
node tests/persistence-check.js verify <id>
```

Note found while doing this: on Windows, stopping `npm start` from a parent tool can leave the
`node` child process running, so the first "restart" attempt was not a real restart (the old
process still answered `/health`). The server process itself was then terminated and the check
repeated. Always confirm `/health` stops answering before starting again.
