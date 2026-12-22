# Changelog

## 2.1.0 (22 December 2026)

**Changed**
- Demo mode saves nothing. Every visitor gets a private sandbox instead of shared data that resets after 30 minutes (`server/demo.js`).

**Added**
- A "Switch to staff" / "Switch to student" button in the demo, so one visitor can request an item and approve it.

**Removed**
- The shared reset, and the `demo_state` table it needed.

## 2.0.0 (22 December 2026)

**Added**
- Demo mode: visitors log in as a student or as lab staff with one click, on sample data that resets itself. It is off unless `DEMO_MODE=true` and the database was set up as a demo (`server/demo.js`). `DEMO_DATABASE` gives it a database of its own on the same server.
- All tests run on GitHub on every push: the API tests, then the app in Chrome with PostgreSQL, with demo mode on and off.
- 9 new API tests, a browser check and a real-PostgreSQL check for demo mode.
- A tab icon that matches the logo. Before, every first visit logged a 404 for it.
- A README that shows the project first, with a GIF and screenshots. The course details moved to `docs/coursework.md`.

**Unchanged**
- Existing routes, the rules for bookings, and what `npm run db:setup` does when demo mode is off.

## 1.0.3 (7 December 2026)

The version submitted for the course, tag `v1.0.3`.
