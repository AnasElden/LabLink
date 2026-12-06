# LabLink: Lab Equipment Booking System

CSE362c / CSE5531 Web Design Concepts, Fall 2026, Lecture Group C

| Member | ID | Role |
|---|---|---|
| Anas Abduallah Mostafa Ali | 231541 | Team Leader |
| Kareem Sany Zaky | 230379 | Member |

## Problem

Students currently book lab equipment in person or over WhatsApp. They can't see what is available, two students can book the same item for the same time, and lab staff have no clear record of who has what.

LabLink is one place where students see available equipment, request a booking for a time slot and follow its status, while lab staff approve, reject or mark items as returned.

## Scope

**Included**
- Equipment catalog with search and filters (category, availability)
- Booking request form with server-side validation
- Lab staff dashboard: approve, reject, mark returned
- Local login with two roles: `student` and `staff`
- Students view and cancel their own pending requests
- Persistent storage in PostgreSQL

**Excluded:** payments/fines, email/SMS notifications, university SSO, mobile app, production hosting, QR/barcode scanning.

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

## Tech stack

- Front end: HTML, CSS, plain JavaScript (fetch, DOM rendering)
- Server: Node.js + Express, REST JSON API
- Database: PostgreSQL
- Tools: Git/GitHub, Postman

## Project structure

```
public/      front end (HTML, CSS, JS modules)
server/      Express app, routes, middleware
db/          schema.sql, seed.sql
evidence/    ui/ http/ validation/ quality/ security/
docs/        report and presentation material
```

## Run the current prototype (M2)

```bash
npm install
npm start
```

Open http://localhost:3000/landing.html. Sample logins: `student@lablink.test` or `staff@lablink.test` (any password until M3).
Until M3, data is a mock kept in the browser's localStorage (`public/js/api.js`); the API, password check and PostgreSQL come in M3.

## Setup (draft, to be tested before final tag)

Prerequisites: Node.js 20+, PostgreSQL 15+.

```bash
npm install
cp .env.example .env          # then fill in your local DB settings
psql -U postgres -c "CREATE DATABASE lablink"
psql -U postgres -d lablink -f db/schema.sql
psql -U postgres -d lablink -f db/seed.sql
npm run dev
```

Open http://localhost:3000.

## Milestones

| Gate | Week | Status |
|---|---|---|
| M0 Scope, repo, README, J1–J3 | 9 | done |
| M1 Semantic/responsive UI, forms, state plan | 10 | done |
| M2 Client interaction, modular JS, defect fix | 11 | done (mock data in browser, see below) |
| M3 API, server validation, persistence, E2E journey | 12 | |
| M4 Accessibility, regression, security, business-rule test | 13 | |
| M5 Final tag, report, demo | 14–15 | |
