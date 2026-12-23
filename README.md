<h1><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg"><img src="public/logo.svg" alt="LabLink" height="44"></picture></h1>

[![Tests](https://github.com/AnasElden/LabLink/actions/workflows/tests.yml/badge.svg)](https://github.com/AnasElden/LabLink/actions/workflows/tests.yml)

University lab equipment, booked online. Students see what is free and ask for a time slot, and lab staff approve or reject the request. An item can't be booked twice for the same time, even when two requests arrive at the same moment.

**[Try the live demo](https://lablink-nine-rho.vercel.app/login.html)**: choose *As a student* or *As lab staff*, and switch between them at any time. No account needed, and nothing you do is saved.

![A student opens the demo, clicks a free day on the week board, sends a request, switches to lab staff to approve it, and sees it approved in My bookings](docs/images/booking.gif)

## Why

Students book lab equipment in person or over WhatsApp. They can't see what is free, two students can book the same item for the same time, and lab staff have no clear record of who has what. LabLink puts all of it in one place.

- **Students** see a week of bookings for every item, click a free day, and send a request. If the hours they want are taken, LabLink offers the next slot that fits.
- **Lab staff** see what is overdue, what is out and what goes out next. They approve, reject with a reason, and mark items as returned.
- **An item that is late stays "Overdue"** until staff have it back, so nobody is told it is available.

## Worth a look in the code

**No double bookings.** Checking for a clash and saving the booking are two steps, so two requests could both find the slot free. LabLink locks the item's row first (`SELECT ... FOR UPDATE`), and requests for the same item wait for each other. The test sends 10 requests for one slot at once: 1 is accepted and 9 are refused, every round. Without the lock, the same test shows a double booking.
[Code](server/routes/bookings.js) · [Test](tests/pg/concurrency-check.js)

**A public demo that saves nothing.** Every visitor gets a private sandbox. Each request runs the normal code on temporary copies of the tables, in a transaction that always ends in `ROLLBACK`. A visitor's own changes stay in their login session, and logging out erases them. In the test, 20 visitors book the same slot at once, and the real tables stay exactly the same.
[Code](server/demo.js) · [Test](tests/pg/sandbox-check.js)

**Security you can check.** [docs/security.md](docs/security.md) lists 14 threats with the control and the evidence for each: role checks on every request, hashed passwords, a login limit, and protection against SQL injection, stored scripts and cross-site requests.

**No front-end framework.** The pages are plain JavaScript modules that all work the same way: event, state, render. The 3D board on the landing page is Three.js, built from simple shapes without a model file. You can turn it by dragging, and a drawing takes its place where 3D is not available.

## How it fits together

```mermaid
flowchart LR
  browser["<b>Browser</b><br>HTML, CSS, JavaScript modules"]
  subgraph vercel [Vercel]
    pages["<b>Static pages</b><br>public/"]
    api["<b>Express API</b><br>one serverless function"]
  end
  db[("<b>PostgreSQL</b> on Neon<br>users, equipment,<br>bookings, sessions")]
  browser -->|pages| pages
  browser -->|JSON and session cookie| api
  api -->|SQL in transactions| db
```

On a laptop, the same Express app runs as a normal Node.js server and serves the pages too.

| Part | Built with |
|---|---|
| Front end | HTML, CSS, JavaScript modules, Three.js |
| API | Node.js, Express, bcrypt, sessions stored in PostgreSQL |
| Tests | node:test, pg-mem, Playwright, axe-core, GitHub Actions |

## Tests

Every push runs all of these on GitHub ([workflow](.github/workflows/tests.yml)):

| Check | Size | Command |
|---|---|---|
| API, validation, access rules, free-slot search | 54 tests | `npm test` |
| The whole app in Chrome | 21 checks | `npm run check:e2e` |
| 10 requests for one slot at the same moment | 5 rounds | `npm run check:concurrency` |
| Demo visitors change everything, nothing is saved | 16 checks | `npm run check:sandbox` |
| The demo in Chrome, with one-click logins | 11 checks | `npm run check:demo` |
| Bad rows written straight into the database | 7 cases | `npm run check:constraints` |
| Accessibility scan with axe | 8 pages | `npm run check:a11y` |
| Keyboard only, up to the booking form | 4 pages | `npm run check:keyboard` |

`npm test` needs no database. The others need PostgreSQL and the running app (`npm start`), and `check:sandbox` and `check:demo` need demo mode. `check:e2e` and `check:concurrency` need it off.

## Screens

![Landing page: a 3D circuit board with the LabLink logo printed on it, above this week's bookings](docs/images/landing.png)

| The week board | A taken slot, with a free one offered |
|---|---|
| ![Equipment list with a seven-day strip per item that shows booked and pending times](docs/images/board.png) | ![Booking form that says the slot is taken and offers the next free slot of the same length](docs/images/clash.png) |
| **Staff see late items first** | **On a phone** |
| ![Requests page: one overdue item, one item out now, one going out next, and the approved bookings with the late one on top](docs/images/staff.png) | ![Equipment, item page and My bookings on three phones](docs/images/phone.png) |

## Run it on your computer

You need Node.js 20 or newer and PostgreSQL 15 or newer.

```bash
npm install
cp .env.example .env     # set DATABASE_URL, SESSION_SECRET and the two SEED_*_PASSWORD values
npm run db:setup         # creates the database, its tables, 8 items and 3 accounts
npm start                # http://localhost:3000/landing.html
```

Sample accounts: `student@lablink.test`, `student2@lablink.test` and `staff@lablink.test`, with the passwords you set in `.env`.

- `npm run db:demo` adds 8 sample bookings to a database that has none.
- `npm run db:setup -- --reset` wipes the data and starts again.
- For the one-click demo, set `DEMO_MODE=true` and `DEMO_DATABASE=lablink_public_demo`, then run `npm run db:setup` and `npm start`. The demo gets its own database, separate from your bookings.

## API

<details>
<summary>All 15 routes</summary>

| Method | Route | Who | Success | Errors |
|---|---|---|---|---|
| GET | `/api/equipment?search=&category=&available=true` | anyone | 200 | 400 bad category |
| GET | `/api/equipment/schedule?from=&days=` | anyone | 200 when items are taken, not by whom | 400 bad date or length |
| GET | `/api/equipment/:id` | anyone | 200 | 400, 404 |
| POST | `/api/login` | anyone | 200 | 400, 401, 429 too many tries |
| POST | `/api/logout` | logged in | 204 | |
| GET | `/api/me` | logged in | 200 | 401 |
| POST | `/api/bookings` | student | 201 | 400 fields, 401, 403, 409 overlap/maintenance |
| GET | `/api/bookings/mine` | logged in | 200 | 401 |
| GET | `/api/bookings?status=` | staff | 200 | 400, 401, 403 |
| PATCH | `/api/bookings/:id/status` | staff (Approved/Rejected/Returned), owner (Cancelled) | 200 | 400 invalid transition, 401, 403, 404 |
| POST | `/api/equipment` | staff | 201 | 400 fields, 401, 403 |
| PUT | `/api/equipment/:id` | staff | 200 | 400, 401, 403, 404 |
| DELETE | `/api/equipment/:id` | staff | 204 | 400, 401, 403, 404, 409 item has bookings |
| GET | `/api/demo` | anyone | 200 is demo mode on? | |
| POST | `/api/demo-login` | anyone, in demo mode only | 200 | 400 unknown role, 404 demo mode off |

</details>

## Project structure

```
public/      front end (HTML, CSS, JS modules)
server/      Express app, routes, middleware, validation, demo mode
api/         Vercel entry point (the same Express app as one serverless function)
db/          schema, setup, seed and demo data
tests/       API tests, browser checks, PostgreSQL checks and evidence recorders
scripts/     Vercel build step
docs/        security, deployment, architecture and QA review, defect log, coursework
evidence/    recorded test results of the submitted version
report/      course report and slides
```

More to read: [deployment](docs/deploy.md), [architecture and QA review](docs/SYSTEM_ARCHITECTURE_AND_QA_REVIEW.md), [open items](docs/open-defects.md), [changelog](CHANGELOG.md).

## Team

Built for Web Design Concepts at MSA University, Fall 2026. Scope, journeys, milestones and report are in [docs/coursework.md](docs/coursework.md).

- **Anas Abduallah Mostafa Ali**, team leader: front end, API, database and automated tests
- **Kareem Sany Zaky**: testing, deployment, report, architecture and QA review

## Submitted version

The version submitted for the course is tag `v1.0.3`, commit `628f467bbcd7f8062835ce8ea8331af54e3f9424`. Details are in [docs/coursework.md](docs/coursework.md#submitted-version).
