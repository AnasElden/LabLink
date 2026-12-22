# Deploying LabLink

**Live site:** https://lablink-nine-rho.vercel.app (landing page: `/landing.html`)

LabLink is hosted on **Vercel** (Hobby plan) with the database on **Neon** (free PostgreSQL, Frankfurt).
Neither needs a payment card. Render was tried first, but it now asks for a card even for its free
plans; its blueprint (`render.yaml`) is kept at the end of this file as an alternative.

## How it runs on Vercel

| Part | File | What it does |
|---|---|---|
| Static pages | `public/` (`outputDirectory` in `vercel.json`) | HTML, CSS and JS served by Vercel's CDN |
| API | `api/index.js` | The same Express app (`server/app.js`) as one serverless function |
| Routing | `vercel.json` rewrites | `/api/*`, `/health` and `/vendor/*` go to the function |
| Three.js | `vercel.json` `includeFiles` | The 4 Three.js files the landing page needs are bundled with the function, which serves them from `node_modules` as it does locally |
| Region | `vercel.json` `"regions": ["fra1"]` | The function runs in Frankfurt, next to the Neon database |
| Build | `scripts/vercel-build.js` (`npm run vercel-build`) | Runs `db/setup.js`: creates tables, 8 items and 3 accounts on the first deploy, changes nothing afterwards |
| Sessions | `connect-pg-simple`, table `sessions` | Stored in PostgreSQL, so a login works on whichever function instance answers |
| Pool | `server/db.js` | `max: 3` connections per instance on Vercel (10 locally) |

Every push to `main` redeploys automatically.

## Steps (done by the account owner, in the browser)

1. **Neon:** sign in with GitHub, create project `lablink` (region Frankfurt). Copy the **direct**
   connection string (connection pooling off) and remove `&channel_binding=require` from its end.
2. **Vercel:** sign in with GitHub, **Add New > Project**, import `AnasElden/LabLink`, framework preset
   **Other**. Leave build and output settings empty (`vercel.json` sets them).
3. Add the environment variables (Production and Preview):

   | Variable | Value |
   |---|---|
   | `NODE_ENV` | `production` (secure cookies, trusts the HTTPS proxy, no PID in `/health`) |
   | `SESSION_SECRET` | a random string: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
   | `DATABASE_URL` | the Neon string from step 1 |
   | `SEED_STUDENT_PASSWORD` | password for `student@lablink.test` and `student2@lablink.test` |
   | `SEED_STAFF_PASSWORD` | password for `staff@lablink.test` |

   The values are stored only in Vercel, never in the repo.
4. **Deploy.** Vercel may ask to confirm the account by an emailed code first.
5. Open `/health`: it should return `{"ok":true,"startedAt":"..."}` (no `pid` in production).

## Checked on the live site (7 Dec 2026)

- `/health` 200 without the PID; `X-Content-Type-Options`, `X-Frame-Options: DENY` and
  `Referrer-Policy` headers present; the function answers from `fra1`.
- Landing page renders the 3D board with no console errors; all 4 `/vendor/...` files return 200.
- Login sets `lablink.sid` with `HttpOnly; Secure; SameSite=Lax`; `/api/me` with it returns 200.
- Browser regression against the live URL: **20/20 in Chrome and 20/20 in Edge**
  (`evidence/quality/regression-live-chrome.txt`, `regression-live-edge.txt`).

```powershell
$env:LABLINK_URL = "https://lablink-nine-rho.vercel.app"; npm run check:e2e -- chrome
```

The seed passwords in your local `.env` must match the ones given to Vercel. The suite leaves a few test
bookings under the sample student account; it deletes the equipment item it creates.

### Problems found while deploying

- **Three.js returned 404.** The build first copied Three.js into `public/vendor/`, but Vercel did not
  serve those files. Fixed by routing `/vendor/*` to the function and bundling the 4 files with
  `includeFiles` (commit `b33e312`).
- **First live run 19/20.** The function ran in Washington (Vercel's default) while the database is in
  Frankfurt, so each search took longer, and the test counted the cards after a fixed 400 ms. The app was
  right; the test was not. The function now runs in `fra1`, and the test waits for the expected count
  (up to 8 s) instead of a fixed delay (commit `2d98beb`).

## Turning the live site into a public demo (version 2.0)

The live site runs this way since version 2.0. Demo mode gives every visitor staff access and deletes all bookings at
each reset, so the demo gets a database of its own, next to the first one on the same Neon server. `DATABASE_URL` stays
as it is, so no password has to be copied.

1. **Vercel:** in the project's environment variables (Production and Preview), add `DEMO_MODE` = `true` and
   `DEMO_DATABASE` = `lablink_public_demo`. Keep the other variables.
2. Deploy (a push to `main`, or **Redeploy**). The first build creates that database with its tables, marks it as a
   demo and adds 8 sample bookings. Nothing in the first database changes.
3. Check that `/api/demo` returns `{"enabled":true,"resetMinutes":30}` and that the login page shows the two buttons.

To leave demo mode, remove `DEMO_MODE` and deploy again. The site is then back on the first database, with everything
that was in it.

Without `DEMO_DATABASE` the demo uses the first database. If that one has bookings, the build stops with a clear
message, nothing is deleted, and the version that was online stays online.

Vercel also builds every other branch that is pushed, with the **Preview** variables. With the two variables above,
previews share the demo database with the live site. Without them, they work on the first database.

## Limits of the free plans (check the providers' pages; they change)

- **Login limiter (open item O-04):** it is kept in memory, and each serverless instance has its own
  memory, so on Vercel the 5-tries limit is per instance and resets when an instance is recycled.
  Moving the counts into PostgreSQL would fix it.
- **Cold start:** the first request after a quiet period starts a new function instance, and Neon's free
  database suspends when idle and wakes on the next query, so the first page load is slower. Open the
  site a few minutes before a demo. (Warm API requests measured 0.43-0.56 s from the team laptop.)
- **Neon free plan:** limited storage and compute hours per month; far more than a course demo needs.

## Alternative: Render (needs a payment card)

`render.yaml` is a Render Blueprint: a free PostgreSQL database `lablink-db` and a web service that
installs with `npm ci`, starts with `node db/setup.js && node server/index.js`, and is health-checked at
`/health`. **New > Blueprint**, pick the repo, enter the two seed passwords, **Apply**. Render generates
`SESSION_SECRET` and links `DATABASE_URL` itself. Its free web service sleeps when idle, and its free
database expires after a set period.

## Production rehearsal (local, 7 Dec 2026, before hosting)

A clean copy of the repo was installed with `NODE_ENV=production npm ci` (no test tools installed) and
started with `NODE_ENV=production`. Checked:

- `/health` answers without the PID; security headers present; Three.js served from `/vendor/three`.
- Login over plain HTTP sets **no** cookie; behind an HTTPS proxy (`X-Forwarded-Proto: https`) the cookie
  is `HttpOnly; Secure; SameSite=Lax`, and `/api/me` with it returns 200.
- `db/setup.js` on a brand-new database creates it, loads 8 items and 3 accounts; a second run changes nothing
  (throwaway database `lablink_deploytest`, dropped afterwards).
- `tests/pg/session-race-check.js`: 0/200 lost logins (see `docs/defect-log.md` N-01).
- The Vercel layout (static `public/` plus the function for `/api` and `/health`) was imitated locally on
  a throwaway database: browser regression 20/20, `npm test` 39/39.
