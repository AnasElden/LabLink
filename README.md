# LabLink: Lab Equipment Booking System

CSE362c / CSE5531 Web Design Concepts, Fall 2026, Lecture Group C

| Member | Role |
|---|---|
| Anas Abduallah Mostafa Ali | Team Leader |
| Kareem Sany Zaky | Member |

## Submission at a glance

| Requirement | Where |
|---|---|
| Fully working web application | Live: **https://lablink-nine-rho.vercel.app/landing.html** (or run locally, see [Setup](#setup)) |
| Source code / GitHub repository | https://github.com/AnasElden/LabLink, submitted tag `v1.0.3` |
| Setup and running instructions | [Setup](#setup) below; hosting steps in [docs/deploy.md](docs/deploy.md) |
| Testing evidence | [Tests](#tests) below; results in `evidence/`; summary in the report, Section 8 |
| Report and slides | [`report/lablink-report.pdf`](report/lablink-report.pdf), [`report/lablink-slides.pdf`](report/lablink-slides.pdf) |

## Problem

Students currently book lab equipment in person or over WhatsApp. They can't see what is available, two students can book the same item for the same time, and lab staff have no clear record of who has what.

LabLink is one place where students see available equipment, request a booking for a time slot and follow its status, while lab staff approve, reject or mark items as returned.

## Scope

**Included**
- Equipment catalog with search and filters (category, availability)
- Booking request form with server-side validation
- Lab staff dashboard: approve, reject, mark returned
- Manage Equipment page for staff: add, edit and delete items (an item can only be deleted if it was never booked; otherwise it is marked under maintenance, so booking history is kept)
- Local login with two roles: `student` and `staff`
- Students view and cancel their own pending requests
- Persistent storage in PostgreSQL

**Excluded:** payments/fines, email/SMS notifications, university SSO, mobile app, QR/barcode scanning. (Production hosting was not required; the app was deployed anyway, see [Deployment](#deployment).)

## User journeys

### J1 Browse or discover
A student opens the Equipment page and sees cards (name, category, lab location, status: Available / Booked / Under maintenance). They search (e.g. "oscilloscope") and filter by category or availability; with no match, "No equipment found" is shown. Clicking an item shows its details and upcoming bookings.

`GET /api/equipment?search=oscilloscope&category=electronics&available=true` → `200` JSON array

### J2 Create or submit
A logged-in student submits a booking: equipment, start, end, purpose. The server checks:
- required fields present, equipment exists
- start is in the future, end is after start
- duration ≤ 7 days
- item not under maintenance, and no overlapping Pending/Approved booking (**business rule**, `409 Conflict`)
- purpose is 10–300 characters

Valid → booking saved as `Pending`, `201 Created`, shown in "My Bookings". Invalid → `400` with a field-level message.

### J3 Review or update
Only `staff` can act. Staff open Pending Requests and approve or reject (reject needs a reason), then later mark Approved bookings as Returned. The staff member and decision time are stored.

`PATCH /api/bookings/:id/status` → `200`; student → `403`; not logged in → `401`; invalid transition (e.g. Rejected → Returned) → `400`.

Allowed transitions: `Pending → Approved | Rejected | Cancelled (by owner)`, `Approved → Returned`.

Staff also keep the catalog current on **Manage Equipment**: `POST /api/equipment` (201), `PUT /api/equipment/:id` (200), `DELETE /api/equipment/:id` (204, or `409` when the item has bookings).

## Tech stack

- Front end: HTML, CSS, plain JavaScript (fetch, DOM rendering)
- Server: Node.js + Express, REST JSON API
- Database: PostgreSQL
- Tools: Git/GitHub, Postman

## Project structure

```
public/      front end (HTML, CSS, JS modules)
server/      Express app, routes, middleware, validation
api/         Vercel entry point (the same Express app as one serverless function)
db/          schema.sql, seed.sql, setup, seed and demo-data scripts
tests/       API tests (npm test), browser checks, PostgreSQL checks and evidence recorders
evidence/    ui/ http/ validation/ quality/ security/
docs/        security, defect log, open items, state plan, deploy guide, demo script
report/      report and slides (PDF and LaTeX source), figures
scripts/     Vercel build step
```

## Setup

Prerequisites: Node.js 20+, PostgreSQL 15+.

```bash
npm install
cp .env.example .env          # set DATABASE_URL, SESSION_SECRET and the two SEED_*_PASSWORD values
npm run db:setup              # creates the database, tables, sample equipment and sample accounts
npm start
```

Open http://localhost:3000/landing.html. Sample accounts: `student@lablink.test`, `student2@lablink.test`, `staff@lablink.test`, with the passwords you set in `.env`.

> Tested on 6 Dec 2026 with Node.js 26 and PostgreSQL 16 on Windows 11. `npm run db:setup -- --reset` wipes and recreates the data.

Demo data (optional): `npm run db:demo` adds 8 realistic bookings (approved, pending, returned, rejected) relative to today. It refuses to run if bookings already exist, so use it on a fresh or separate database such as `lablink_demo`.

## Deployment

**Live site: https://lablink-nine-rho.vercel.app/landing.html**

Hosted on Vercel (static `public/` plus the Express API as one serverless function, `api/index.js`) with
PostgreSQL on Neon, both on free plans with no payment card. The browser regression passed 20/20 in Chrome
and Edge against the live site (`evidence/quality/regression-live-*.txt`). Steps, settings, the problems
found while deploying and the free-plan limits are in [docs/deploy.md](docs/deploy.md). A Render
blueprint (`render.yaml`) is kept as an alternative.

## Tests

```bash
npm test
```

Runs the API tests (J1-J3 status codes, validation, the 409 overlap rule, role checks, and stored rows) against `pg-mem`, an in-memory PostgreSQL emulator, so they run without a database install. `node tests/mem-server.js` starts the app on the emulator at port 3001 for browser checks only: its data is lost on stop, so it is **not** the persistent app.

Checks against the real app (start it first with `npm start`, PostgreSQL running):

```bash
npm run check:e2e -- chrome          # browser regression suite (or msedge)
npm run check:a11y -- chrome         # axe-core accessibility scan of every page
npm run check:keyboard -- chrome     # keyboard-only journey and focus checks
npm run check:concurrency            # 10 simultaneous overlapping bookings -> one 201, nine 409
```

```bash
node tests/pg/http-evidence.js        # HTTP transcripts with stored-row checks -> evidence/http/
node tests/pg/security-evidence.js    # each security control verified -> evidence/security/
```

Results are in `evidence/http/`, `evidence/security/`, `evidence/quality/`, `evidence/validation/` and `evidence/ui/`; security controls in `docs/security.md`,
defects in `docs/defect-log.md`, open items in `docs/open-defects.md`.

## API

| Method | Route | Who | Success | Errors |
|---|---|---|---|---|
| GET | `/api/equipment?search=&category=&available=true` | anyone | 200 | 400 bad category |
| GET | `/api/equipment/:id` | anyone | 200 | 400, 404 |
| POST | `/api/login` | anyone | 200 | 400, 401 |
| POST | `/api/logout` | logged in | 204 | |
| GET | `/api/me` | logged in | 200 | 401 |
| POST | `/api/bookings` | student | 201 | 400 fields, 401, 403, 409 overlap/maintenance |
| GET | `/api/bookings/mine` | logged in | 200 | 401 |
| GET | `/api/bookings?status=` | staff | 200 | 400, 401, 403 |
| PATCH | `/api/bookings/:id/status` | staff (Approved/Rejected/Returned), owner (Cancelled) | 200 | 400 invalid transition, 401, 403, 404 |
| POST | `/api/equipment` | staff | 201 | 400 fields, 401, 403 |
| PUT | `/api/equipment/:id` | staff | 200 | 400, 401, 403, 404 |
| DELETE | `/api/equipment/:id` | staff | 204 | 400, 401, 403, 404, 409 item has bookings |

## Report and presentation

- Report: [`report/lablink-report.pdf`](report/lablink-report.pdf)
- Slides: [`report/lablink-slides.pdf`](report/lablink-slides.pdf)
- Demo script: [`docs/demo-script.md`](docs/demo-script.md).


## Submitted version

| | |
|---|---|
| Tag | `v1.0.3` |
| Commit | `628f467bbcd7f8062835ce8ea8331af54e3f9424` |
| Date | 7 Dec 2026 |

Check it with `git fetch --tags` and `git rev-parse v1.0.3^{commit}`. Both team members confirm this tag and hash before submission. (This section was added in the commit after the tag, so the tagged commit itself does not contain its own hash. `v1.0.0` was the first tag; `v1.0.1` adds Kareem's contributions to the report; `v1.0.2` adds the live deployment on Vercel; `v1.0.3` is the final version.) Later commits on `main` only tidy this README and remove the GitHub links from the landing page footer; the application is otherwise unchanged.

## Milestones

| Gate | Week | Status |
|---|---|---|
| M0 Scope, repo, README, J1–J3 | 9 | done |
| M1 Semantic/responsive UI, forms, state plan | 10 | done |
| M2 Client interaction, modular JS, defect fix | 11 | done (mock data in browser, see below) |
| M3 API, server validation, persistence, E2E journey | 12 | done (restart proof in `evidence/validation/`) |
| M4 Accessibility, regression, security, business-rule test | 13 | done (`evidence/quality/`, `docs/security.md`) |
| M5 Final tag, report, demo | 14–15 | done (`report/`, `docs/demo-script.md`, tag `v1.0.3`, live on Vercel) |
