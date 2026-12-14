# LabLink demo script (about 7 minutes)

Two speakers: **A** = Anas, **K** = Kareem. Times are targets.

## Individual discussion

The discussion is individual (each student is assessed alone, in their own lecture slot), so **each of us
must be able to run the whole demo below alone**, both A and K parts, and explain any part of the code.
The quickest option is the live site, https://lablink-nine-rho.vercel.app/landing.html (open it a few
minutes early so the server and database wake up). The local setup below is the backup if the network fails.

## Before the demo (5 minutes before)

1. Fresh demo data in a separate database, so the real one is not touched:
   set `DATABASE_URL` in `.env` to a database named `lablink_demo`, then
   ```
   npm run db:setup -- --reset
   npm run db:demo
   npm start
   ```
2. Open `http://localhost:3000` in Chrome. Open a second window (private/incognito) for the staff account.
3. Have the slides open on slide 1 and `evidence/` open in the editor.
4. Accounts: `student@lablink.test` (Kareem's part) and `staff@lablink.test` (Anas's part), with the
   passwords set in `.env`. Type the passwords; never show them on screen.

## Script

| Time | Who | Do | Say |
|---|---|---|---|
| 0:00 | A | Slides 1–3 | Problem: bookings over WhatsApp, no availability, double bookings. LabLink: one place for students and lab staff. |
| 0:45 | A | Landing page, then **Equipment** | J1. The catalog shows live status: available, booked now, under maintenance. |
| 1:15 | A | Type `oscilloscope`, pick *Electronics*, tick *Available only*; then type `zzz` | Search and filters run from state; with no match we show an empty state, not a blank page. |
| 1:45 | A | Open *Arduino Mega Kit* | Details, upcoming bookings, and where the lab is on the floor map. |
| 2:00 | K | Log in as the student; on the booking form pick an end before the start and a 5-character purpose; submit | J2. Field errors appear next to each field; nothing was sent. The server checks the same rules again. |
| 2:40 | K | Fix the fields; pick a slot that overlaps the Pending booking shown under *Upcoming*; submit | Business rule: the overlap is refused with 409 and a clear message. |
| 3:00 | K | Pick a free slot; submit; open **My Bookings** | 201 Created; the new booking is Pending. |
| 3:30 | A | Staff window: log in as staff; **Staff Dashboard** | J3. Only staff can see this; a student gets 403 from the API. |
| 3:50 | A | **Reject** one request; type a reason; confirm | A reason is required; the decision, the staff member and the time are stored. |
| 4:10 | A | **Approve** Kareem's new booking; back in the student window, refresh My Bookings | The student sees Approved; the catalog shows the item as booked during that slot. |
| 4:30 | K | **Manage Equipment**: add an item, edit it, try to delete *Arduino Mega Kit* | Full CRUD. Items with bookings cannot be deleted (409), so history stays intact. |
| 5:10 | K | Show `evidence/validation/concurrency-real-postgres.txt` | 10 requests at the same moment for one slot: one 201, nine 409, five rounds. |
| 5:40 | A | Slide "D-02" | Our insufficient-evidence case: a restart that was not a restart, and how we fixed the check. |
| 6:20 | A | Slide "Quality and security" | 39 API tests, 20/20 browser checks in Chrome and Edge, axe 0 violations, 13 threats with evidence. |
| 6:45 | K | Slide "Limitations and next steps", then "Submitted version" | Open items and the release tag. |
| 7:00 | | | Questions. |

## If something goes wrong

- **Login says too many attempts (429):** wait 15 minutes or restart the server (the limiter is in memory).
- **Demo data already used:** `npm run db:setup -- --reset` then `npm run db:demo` (only on `lablink_demo`).
- **Server does not start:** check `DATABASE_URL` in `.env` and that PostgreSQL is running; `/health` must answer.
- **Projector too narrow:** the app works from 375 px wide; zoom out with Ctrl + minus.
