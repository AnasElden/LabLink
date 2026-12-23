# Changelog

## 3.1.0 (23 December 2026)

**Added**
- A logo: an L, and a free slot next to it. It is in the header, the browser tab, on the 3D board, and in the picture shown when someone shares the link.
- The equipment list says how long an item stays free ("Until Fri 10:00") or when it is back ("Back Thu 17:00").

**Changed**
- The 3D board on the landing page is larger, is shown on phones too, and turns when you drag it. Visitors who save data get a drawing.

## 3.0.0 (23 December 2026)

**Added**
- Week board: the equipment list shows seven days of bookings for every item, and a click on a free day opens the booking form with that day filled in. New route `GET /api/equipment/schedule`.
- The booking form says whether a slot is free before the request is sent, and offers the next free slot if it is not.
- Staff see what is overdue, what is out and what goes out next, above the requests.
- "Add to calendar" for approved bookings.

**Changed**
- An approved item that was not marked as returned after its end time is `overdue`. Before, it was shown as available.
- New design for all pages. The landing page shows real bookings, and the example quotes are gone.

**Fixed**
- In the demo, switching role right after a change could lose that change.
- "Cancel editing" was visible on the inventory page when nothing was being edited.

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
