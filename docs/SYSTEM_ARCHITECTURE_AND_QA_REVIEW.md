# LabLink System Architecture & QA Review

> **Document Scope:** Independent technical architecture review, manual & edge-case QA test-case matrix, and actionable non-breaking engineering recommendations for **LabLink: Lab Equipment Booking System** (`AnasElden/LabLink`, inspected at `main` after tag `v1.0.3`).  
> **Intended Use:** Supplements existing project documentation ([`docs/security.md`](security.md), [`docs/open-defects.md`](open-defects.md), [`docs/defect-log.md`](defect-log.md), [`docs/interaction-state-plan.md`](interaction-state-plan.md), and [`docs/deploy.md`](deploy.md)) with an end-to-end architectural synthesis, gap-focused QA suite, and concrete hardening items.

---

## 1. Executive Summary & System Workflow

### 1.1 System Purpose & Core Journeys

LabLink centralizes university lab inventory management and equipment reservations, replacing informal in-person and WhatsApp sign-ups with an auditable web workflow across two roles (`student` and `staff`):

- **J1 — Browse & Discover Equipment (Public):** Visitors and logged-in users search equipment (`name`/`description` `ILIKE`), filter by `category` or live `available=true` status, inspect item details (`GET /api/equipment/:id`) including schematic lab floor routing (`public/js/floor-map.js`), and view upcoming `Pending`/`Approved` reservation windows.
- **J2 — Submit Booking Requests (Student):** Authenticated `student` accounts submit time-bounded requests (`start_time`, `end_time`, `purpose`). Server-side validation and PostgreSQL row locking (`SELECT ... FOR UPDATE`) prevent reservations on maintenance items and reject overlapping `Pending` or `Approved` slots (`409 Conflict`).
- **J3 — Review, Lifecycle & Catalog Management (Staff & Student Owner):** Authenticated `staff` users approve or reject `Pending` requests (rejection requires a `3–300` char reason), mark `Approved` bookings as `Returned`, and manage equipment inventory via `manage-equipment.html` (`POST`/`PUT`/`DELETE /api/equipment`). Students may cancel their own `Pending` requests from `my-bookings.html`.

### 1.2 Technology Stack & Deployment Topology

| Layer | Technology | Implementation Details |
|---|---|---|
| **Runtime & API** | Node.js `>=20`, Express `^4.22.3` | `createApp()` factory in `server/app.js`; local HTTP server in `server/index.js`; serverless adapter in `api/index.js` |
| **Database** | PostgreSQL `>=15` via `pg` `^8.23.1` | Parameterized queries and explicit `BEGIN`/`COMMIT`/`ROLLBACK` transactions in `server/db.js` (`max: 3` on Vercel, `10` locally) |
| **Auth & Sessions** | `express-session` `^1.19.0`, `connect-pg-simple` `^10.0.0`, `bcryptjs` `^3.0.3` | Cookie `lablink.sid` (`httpOnly`, `sameSite: 'lax'`, `secure` in production, `8h` TTL) stored in `sessions`; bcrypt cost `10`; per-IP+email rate limiter (`server/middleware/login-limit.js`) |
| **Frontend** | HTML5, CSS3, Vanilla ES Modules | Unidirectional `event -> state -> derive -> render()` modules in `public/js/*.js`; local Three.js (`^0.187.0`) served via `/vendor/three*` with SVG fallback (`public/js/art.js`) |
| **Hosting & Build** | Vercel (`vercel.json`, `scripts/vercel-build.js`) + Neon PostgreSQL | Static `public/` on Vercel CDN; `/api/*`, `/health`, `/vendor/*` rewritten to `api/index.js` (`fra1`); `render.yaml` retained as Render blueprint alternative |
| **Automated QA** | `node:test`, `pg-mem` `^3.0.14`, `playwright-core` `^1.65.2`, `axe-core` `^4.14.1` | Fast unit/API suite (`tests/api.test.js`, `tests/validation.test.js`, `tests/login-limit.test.js`), browser E2E (`tests/browser/regression.js`), WCAG 2.1 A/AA & keyboard checks, and real-PostgreSQL verification scripts (`tests/pg/*`) |

### 1.3 System Architecture Flow

```mermaid
flowchart LR
    B["Browser Client<br/>(public/*.html + ES Modules)"] -->|"Static HTML/CSS/JS<br/>(Vercel CDN / Express Static)"| CDN["Static Delivery<br/>(public/)"]
    B -->|"JSON API + lablink.sid Cookie<br/>(/api/*, /health, /vendor/*)"| APP["Express App (server/app.js)<br/>Security Headers · 10kb Limit<br/>JSON Guard (415) · Session"]
    APP -->|/api/login, /logout, /me| AUTH["Auth Router + Login Limiter<br/>(routes/auth.js, middleware/login-limit.js)"]
    APP -->|/api/equipment| EQ["Equipment Router<br/>(routes/equipment.js)"]
    APP -->|/api/bookings| BK["Bookings Router<br/>(routes/bookings.js)"]
    EQ & BK --> VAL["Validation & RBAC<br/>(validation.js, middleware/auth.js)"]
    AUTH & EQ & BK --> DB["pg Pool & Transaction Helper<br/>(server/db.js)"]
    APP -->|"connect-pg-simple"| SESS[("PostgreSQL: sessions")]
    DB --> PG[("PostgreSQL:<br/>users · equipment · bookings")]
```

### 1.4 Database Schema & Business Rules (`db/schema.sql`)

| Table | Columns & Types | Database Constraints & Indexes |
|---|---|---|
| **`users`** | `id` (`SERIAL PK`), `name` (`VARCHAR(100)`), `email` (`VARCHAR(150)`), `password_hash` (`TEXT`), `role` (`VARCHAR(10)`), `created_at` (`TIMESTAMPTZ`) | `email UNIQUE`; `CHECK (role IN ('student', 'staff'))` |
| **`equipment`** | `id` (`SERIAL PK`), `name` (`VARCHAR(100)`), `category` (`VARCHAR(50)`), `lab_location` (`VARCHAR(100)`), `description` (`TEXT`), `under_maintenance` (`BOOLEAN DEFAULT false`) | Seeded with 8 items (`microcontrollers`, `electronics`, `sensors`, `cameras`, `laptops`) |
| **`bookings`** | `id` (`SERIAL PK`), `equipment_id` (`INT FK`), `student_id` (`INT FK`), `start_time` (`TIMESTAMPTZ`), `end_time` (`TIMESTAMPTZ`), `purpose` (`VARCHAR(300)`), `status` (`VARCHAR(10)`), `reject_reason` (`TEXT`), `decided_by` (`INT FK`), `decided_at` (`TIMESTAMPTZ`), `created_at` (`TIMESTAMPTZ`) | `CHECK (char_length(purpose) BETWEEN 10 AND 300)`; `CHECK (status IN ('Pending', 'Approved', 'Rejected', 'Returned', 'Cancelled'))`; `CHECK (end_time > start_time)`; `CHECK (end_time - start_time <= INTERVAL '7 days')`; Indexes: `idx_bookings_equipment_time (equipment_id, start_time, end_time)` and `idx_bookings_status (status)` |
| **`sessions`** | Managed by `connect-pg-simple` | Auto-created if missing (`server/index.js`, `api/index.js`) |

#### Booking Lifecycle State Machine (`server/validation.js`, `server/routes/bookings.js`)

```mermaid
stateDiagram-v2
    [*] --> Pending: "POST /api/bookings (student)"
    Pending --> Approved: "PATCH /status (staff)"
    Pending --> Rejected: "PATCH /status (staff + reason 3..300 chars)"
    Pending --> Cancelled: "PATCH /status (owner student)"
    Approved --> Returned: "PATCH /status (staff)"
    Rejected --> [*]
    Cancelled --> [*]
    Returned --> [*]
```

#### Critical Implementation Nuances Observed in Code
1. **Derived Catalog Status Precedence (`server/routes/equipment.js`):** Status is computed via `STATUS_SQL` + `BUSY_JOIN` on every read: `under_maintenance` $\rightarrow$ `'maintenance'` overrides an active `Approved` slot $\rightarrow$ `'booked'`, otherwise `'available'`. A `Pending` booking covering `now()` still displays as `'available'` in the catalog card, even though it blocks overlapping bookings (`409`) and appears in `GET /api/equipment/:id`'s `upcoming` array.
2. **Row-Locked Concurrency (`POST /api/bookings` & `DELETE /api/equipment/:id`):** Both endpoints acquire `SELECT ... FROM equipment WHERE id = $1 FOR UPDATE` inside `transaction()`, preventing simultaneous double-bookings and preventing an item deletion from interleaving with a new booking.
3. **Equipment Deletion Guard (`DELETE /api/equipment/:id`):** Refuses deletion with `409` if any `Pending`/`Approved` bookings exist or if any historical bookings (`Rejected`/`Returned`/`Cancelled`) exist, preserving audit integrity. Notice the SQL deliberately uses `COALESCE(SUM(CASE ...), 0)` instead of `COUNT(*) FILTER (...)` for `pg-mem` compatibility.
4. **Client vs. Server Validation Asymmetry:**
   - `public/js/booking-form.js` (`<form novalidate>`) does **not** enforce `start_time > now()` or `<= 7 days` in `clientErrors()`; those are enforced by `server/validation.js` and returned as `400` field errors.
   - `public/js/staff.js` rejects an empty `reject_reason` in the modal, **but does not enforce the `3–300` character rule before closing `<dialog>`**. Entering `"no"` closes the modal, fails server validation with `400`, and forces staff to reopen the dialog and re-enter the reason.
   - `public/js/manage-equipment.js` checks `name` (`>= 2`), `category`, and `lab_location` (`>= 2`) client-side, delegating `> 100` char limits and `description > 500` checks to `validateEquipment()`.

### 1.5 Complete API Surface & Access Matrix

| Method | Route | Access | Success | Error Codes |
|---|---|---|---|---|
| `GET` | `/health` | Public | `200` (`ok`, `startedAt`, `pid` in non-prod) | — |
| `POST` | `/api/login` | Public (rate-limited) | `200` safe user object | `400`, `401`, `429` (`Retry-After`) |
| `POST` | `/api/logout` | Any (empty or JSON body) | `204` (clears `lablink.sid`) | `415`, `500` |
| `GET` | `/api/me` | Authenticated | `200` session user | `401` |
| `GET` | `/api/equipment` | Public | `200` sorted by `name` | `400` (`search > 100`, invalid `category`) |
| `GET` | `/api/equipment/:id` | Public | `200` item + `upcoming` bookings | `400`, `404` |
| `POST` | `/api/equipment` | `staff` | `201` + `Location` | `400`, `401`, `403` |
| `PUT` | `/api/equipment/:id` | `staff` | `200` updated item | `400`, `401`, `403`, `404` |
| `DELETE` | `/api/equipment/:id` | `staff` | `204` | `400`, `401`, `403`, `404`, `409` |
| `POST` | `/api/bookings` | `student` | `201` + `Location` | `400`, `401`, `403`, `409` |
| `GET` | `/api/bookings/mine` | Authenticated | `200` (`ORDER BY id DESC`) | `401` |
| `GET` | `/api/bookings?status=` | `staff` | `200` (`ORDER BY start_time`) | `400`, `401`, `403` |
| `PATCH` | `/api/bookings/:id/status` | `staff` / owner `student` | `200` updated booking | `400`, `401`, `403`, `404` |

---

## 2. Manual & Edge-Case QA Test-Case Suite

> **Execution Baseline:** Run manual and edge-case checks against **real PostgreSQL** (`npm run db:setup -- --reset` + `npm start`) rather than `tests/mem-server.js`, because `pg-mem` strips `CHECK (end_time - start_time <= INTERVAL '7 days')` and executes sequentially in memory.
> **Coverage Legend:** **Covered** = verified in `tests/`; **Partial** = core happy/error path tested, specific boundary/edge condition untested; **Gap** = not yet covered by automated scripts.

### 2.1 Double-Booking Prevention, Time Windows & Concurrency (J2)

| ID | Scenario | Preconditions & Inputs | Execution Steps | Expected Result | Current Coverage |
|---|---|---|---|---|---|
| **TC-BKG-01** | Full overlap matrix against `Pending` & `Approved` | Existing booking `[T+48h, T+52h]` on equipment `#6` (`Pending`, then `Approved`) | Submit identical `[48, 52]`, inside `[49, 50]`, enclosing `[47, 53]`, head `[46, 49]`, and tail `[51, 54]` | All 5 return `409 Conflict` with status-specific message (`pending`/`approved`); DB row count unchanged | **Covered** (`api.test.js`) |
| **TC-BKG-02** | Touching boundary slots (back-to-back) | Existing booking `[T+48h, T+52h]` on `#6` | Submit `[T+44h, T+48h]` and `[T+52h, T+54h]` | Both return `201 Created`; half-open interval logic permits exact adjacency | **Covered** (`api.test.js`) |
| **TC-BKG-03** | Concurrent booking race on real PostgreSQL | Real PG running; free slot on equipment `#2` | Send 10 simultaneous `POST /api/bookings` for overlapping minutes (`npm run check:concurrency`) | Exactly one `201 Created`, nine `409 Conflict`, and 1 active row in `bookings` | **Covered** (`tests/pg/concurrency-check.js`) |
| **TC-BKG-04** | Re-booking slot freed by `Returned` booking | Student has `Approved` booking `[T+30h, T+34h]` on `#2` | Staff marks booking `Returned` (even *before* `end_time`); Student 2 immediately requests `[T+30h, T+34h]` on `#2` | Returns `201 Created`; `Returned` bookings do not block slots | **Gap** (`api.test.js` covers `Rejected` & `Cancelled`, not `Returned`) |
| **TC-BKG-05** | Invalid date ranges & past-start UI/API parity | Logged-in student on `equipment.html?id=1` | 1. Submit `start = now - 5m`, `end = now + 2h` (bypassing picker `min` via typing or API).<br>2. Submit `start = end` (`now + 2h`).<br>3. Submit `start = "not-a-date"`. | 1. API returns `400` (`fields.start_time`: `"Start must be in the future."`); UI shows inline field error.<br>2. `400` (`fields.end_time`: `"End must be after the start."`).<br>3. `400` (`"...not a valid date."`). | **Partial** (`validation.test.js` covers boundaries; UI round-trip for server-only `start <= now` & `> 7d` untested) |
| **TC-BKG-06** | Exact 7-day boundary on real PostgreSQL (`INTERVAL '7 days'` vs `604,800,000 ms`) | Real PostgreSQL running; logged-in student | 1. Submit `end - start` = exact `7 days` (`168h 00m 00s`), including across a DST change date.<br>2. Submit `7 days + 1 minute` via UI form (`equipment.html`) and API. | 1. `201 Created` (`validation.js` and PG `CHECK` both accept exact 168h).<br>2. `400` (`fields.end_time`: `"A booking can be at most 7 days."`), highlighted in UI form. | **Partial** (`validation.test.js` tests JS only; `constraints-check.js` tests 7d+1h directly in SQL; UI 7-day round-trip untested) |
| **TC-BKG-07** | `purpose` whitespace trimming & `300`-char DB fit | Logged-in student; valid future dates | 1. Submit `"   " + "a".repeat(300) + "   "` (306 raw chars, 300 trimmed).<br>2. Submit `"   " + "a".repeat(9) + "   "` (15 raw, 9 trimmed). | 1. `201 Created` (`validateBooking` trims before persisting to `VARCHAR(300)`).<br>2. `400` (`Purpose must be 10 to 300 characters.`). | **Partial** (`9` trimmed tested in `validation.test.js`; `300`+padding against PG `VARCHAR(300)` untested) |
| **TC-BKG-08** | `equipment_id` type & 32-bit INT upper-bound | Logged-in student | Send `equipment_id`: `0`, `-1`, `1.5`, `"03"`, `2147483648`, `9999` | `"03"` resolves to `#3` (`201`/`409`); `0`, `-1`, `1.5`, `2147483648` -> `400` format error; `9999` -> `400` (`"This equipment does not exist."`) | **Partial** (`validation.test.js` unit-tests `isPositiveInt`, not full HTTP `2147483648`) |

### 2.2 Authentication, Sessions, Rate Limiting & RBAC

| ID | Scenario | Preconditions & Inputs | Execution Steps | Expected Result | Current Coverage |
|---|---|---|---|---|---|
| **TC-AUTH-01** | Case-insensitive login & session fixation prevention | Seeded `student@lablink.test`; pre-existing unauthenticated session cookie | Log in with `"  STUDENT@LabLink.Test  "` | `200 OK`; `req.session.regenerate()` issues a fresh `lablink.sid` cookie; no `password_hash` in response | **Partial** (`02-auth.txt` checks login ID change; email case/whitespace via HTTP untested) |
| **TC-AUTH-02** | Login rate-limit boundary & `Retry-After` header | Clean limiter state for `student2@lablink.test` | Submit 5 wrong passwords for `student2@lablink.test` (incl. mixed-case `STUDENT2@...`), then submit the *correct* password on attempt 6 | Attempts 1–5 return `401`; attempt 6 returns `429` with `Retry-After` header; `student@lablink.test` from same IP still succeeds (`200`) | **Covered** (`api.test.js`, `login-limit.test.js`) |
| **TC-AUTH-03** | Client `sessionStorage` vs expired/destroyed server session | Student logged in on `equipment.html?id=1`; delete session row from PostgreSQL `sessions` table (or wait 8h) | Click `Submit request` on booking form | API returns `401`; `handleUnauthorized()` clears `sessionStorage['lablink-user']` and redirects to `login.html?next=equipment.html%3Fid%3D1` | **Gap** |
| **TC-AUTH-04** | Staff / Student RBAC & IDOR isolation | Logged-in `student`, `student2`, `staff`, anonymous | Attempt cross-role actions (`GET /api/bookings`, `POST /api/bookings`, `POST/PUT/DELETE /api/equipment`, `PATCH /status` on another student's booking) | Anonymous -> `401`; cross-role / non-owner -> `403`; `GET /api/bookings/mine` called by `staff` returns `200 []` | **Covered** (`01-access-control.txt`, `api.test.js`, except staff on `/mine`) |
| **TC-AUTH-05** | `POST /api/logout` with malformed/non-JSON vs empty body | Logged-in student cookie | 1. Send `POST /api/logout` with `Content-Type: text/plain` and body `x=1`.<br>2. Send `POST /api/logout` with no body/Content-Type. | 1. `415 Unsupported Media Type`.<br>2. `204 No Content`, cookie cleared, subsequent `GET /api/me` returns `401`. | **Partial** (no-body logout covered; `415` on `/logout` with non-JSON header untested) |
| **TC-AUTH-06** | Open-redirect sanitization on `login.html?next=` | Browser on `login.html` | Visit `login.html?next=https://evil.example`, `login.html?next=//evil.example`, and `login.html?next=equipment.html?id=3`, then log in | External/protocol-relative targets ignored (falls back to `index.html`/`staff.html`); valid `equipment.html?id=3` followed | **Gap** |

### 2.3 Catalog Filtering, Derived Availability & Staff Equipment CRUD

| ID | Scenario | Preconditions & Inputs | Execution Steps | Expected Result | Current Coverage |
|---|---|---|---|---|---|
| **TC-CAT-01** | `Pending` vs `Approved` vs `maintenance` derived status | Equipment `#3` has a `Pending` booking covering `now()` | 1. Query `GET /api/equipment`.<br>2. Approve the booking and re-query.<br>3. Update `under_maintenance = true` via `PUT /api/equipment/3` while `Approved` is active. | 1. `#3` shows `'available'` in catalog (and slot appears in `/api/equipment/3` `upcoming`).<br>2. `#3` shows `'booked'` and is excluded by `?available=true`.<br>3. `#3` shows `'maintenance'` (`under_maintenance` takes precedence). | **Gap** |
| **TC-CAT-02** | `search` boundary (`100` vs `101` chars) & wildcard escaping | Public client | Query `?search=%`, `?search=_`, `?search=<100 chars>`, `?search=<101 chars>` | `%` and `_` match literally (`[]`); `100` chars -> `200`; `101` chars -> `400` | **Partial** (`%` and `_` tested; `100`/`101` boundary untested) |
| **TC-CAT-03** | Repeated query parameters (`Array` coercion edge case) | Public client | Query `GET /api/equipment?category=sensors&category=cameras` and `GET /api/bookings?status=Pending&status=Approved` (as staff) | Equipment route silently ignores array `category` (`typeof !== 'string'`) and returns all items (`200`); Bookings route returns `400` (`Unknown status`) | **Gap** |
| **TC-CAT-04** | Stale async filter response race in catalog UI | Open `index.html` with network throttling | Type `"arduino"` (slow), immediately select `Cameras` (fast) | `requestNo` guard discards late `"arduino"` response; UI keeps only Cameras | **Gap** |
| **TC-CRUD-01** | Toggle `under_maintenance = true` on item with existing bookings | Equipment `#3` has active `Pending` & `Approved` bookings | Staff edits `#3` in `manage-equipment.html` and checks `Under maintenance`, saves | `PUT` returns `200` (`status: 'maintenance'`); new bookings return `409`; **verify behavior:** existing `Pending`/`Approved` bookings remain active in DB and Staff Dashboard (known workflow edge case) | **Gap** |
| **TC-CRUD-02** | Concurrent `DELETE /api/equipment/:id` vs `POST /api/bookings` | Never-booked equipment item `#9` | Simultaneously fire `DELETE /api/equipment/9` (staff) and `POST /api/bookings` for `#9` (student) | `FOR UPDATE` serializes both: either delete commits first (booking fails `400` missing item) OR booking commits first (delete fails `409` active booking) | **Gap** |
| **TC-CRUD-03** | Equipment `description` max length & null/empty handling | Logged-in staff | Create item with `description: ""` (or omitted) and with `501` chars | Empty/omitted stored as `NULL`, displayed cleanly on `equipment.html` and `manage-equipment.html`; `501` chars returns `400` (`fields.description`) | **Partial** (`501` tested in `api.test.js`; UI `null` description rendering untested) |

### 2.4 Staff Review Lifecycle & UI Edge Cases (J3)

| ID | Scenario | Preconditions & Inputs | Execution Steps | Expected Result | Current Coverage |
|---|---|---|---|---|---|
| **TC-LIFE-01** | Short reject reason (`< 3` chars) modal UX check | Staff on `staff.html` with a `Pending` booking | Click `Reject`, type `"no"` (2 chars), submit modal | Client closes `<dialog>`, API returns `400` (`"A reason (3 to 300 characters) is required..."`), shown in `#page-alert`; booking stays `Pending` | **Gap** (only empty reason tested in `regression.js`; missing-reason API `400` tested in `api.test.js`) |
| **TC-LIFE-02** | Complete invalid state-transition matrix | Bookings in all 5 states | Attempt all 25 `(from, to)` pairs via `PATCH /api/bookings/:id/status` | Only `Pending -> Approved|Rejected|Cancelled` and `Approved -> Returned` succeed (`200`); all other 21 pairs return `400` | **Covered** (`validation.test.js` covers all 25; subset verified via HTTP in `api.test.js`) |
| **TC-LIFE-03** | Unknown booking ID & invalid status query filter | Logged-in staff | `PATCH /api/bookings/99999/status` `{ "status": "Approved" }` and `GET /api/bookings?status=Archived` | `404 Not Found` and `400 Bad Request` | **Gap** |
| **TC-LIFE-04** | Approval audit metadata overwrite on `Returned` | Booking approved by Staff A, then marked `Returned` by Staff B (or same staff later) | Inspect `bookings.decided_by` and `bookings.decided_at` after `Approved`, then after `Returned` | `decided_by` and `decided_at` update to the `Returned` action, overwriting the approval timestamp (known schema limitation) | **Gap** |

### 2.5 Protocol & Error-Handling Boundaries

| ID | Scenario | Preconditions & Inputs | Execution Steps | Expected Result | Current Coverage |
|---|---|---|---|---|---|
| **TC-SEC-01** | `10kb` JSON body cap (`413`) & malformed JSON (`400`) | Public/logged-in client | Send valid JSON > 10 KB (e.g., 12 KB `purpose`) and malformed JSON `{oops` | `413 Payload Too Large` and `400 Bad Request` (`"Request body is not valid JSON."`) without stack trace | **Covered** (`05-session-headers-limits.txt`, `api.test.js`) |
| **TC-SEC-02** | `equipment.html` load error while logged out or staff | Open `equipment.html?id=9999` or `equipment.html` (no `id`) | Inspect `#form-alert`, `#booking-form`, and `#login-note` | Form is hidden and `#form-alert` shows error; verify `#login-note` text does not contradict error state | **Gap** |

---

## 3. Actionable, Non-Breaking Recommendations for Future Updates

These recommendations build on the already-documented open items in [`docs/open-defects.md`](open-defects.md) (`O-01`–`O-08`) and target concrete areas observed in the codebase without changing existing API contracts or breaking existing clients.

### 3.1 Security & Integrity Hardening

1. **Preserve Approval Audit History (`db/schema.sql`, `server/routes/bookings.js`):**
   - *Current behavior:* `PATCH /api/bookings/:id/status` overwrites `decided_by` and `decided_at` when transitioning `Approved -> Returned`, erasing who approved the loan and when.
   - *Recommendation:* Add nullable `returned_by INT REFERENCES users(id)` and `returned_at TIMESTAMPTZ` columns (or an append-only `booking_events` audit table) via an additive migration so approval metadata stays immutable.
2. **Enforce Database-Level Overlap Exclusion (`O-05`, `db/schema.sql`):**
   - *Current behavior:* Overlap prevention depends on `SELECT ... FOR UPDATE` in `POST /api/bookings`.
   - *Recommendation:* Add a `btree_gist` exclusion constraint (`EXCLUDE USING gist (equipment_id WITH =, tstzrange(start_time, end_time, '[)') WITH &&) WHERE (status IN ('Pending', 'Approved'))`). Half-open range `'[)'` matches the API's touching-boundary rule identically while guarding against out-of-band SQL writes.
3. **Close `POST /api/logout` Empty-Body Exemption & Unify CSP (`O-03`, `server/app.js`, `public/js/api.js`):**
   - *Current behavior:* `server/app.js` exempts `POST /api/logout` with no `Content-Type` header (`mayBeEmpty`), because `logoutRequest()` sends no body. Meanwhile, `O-03` notes `landing.html` inline `<script>`/`<style>` blocks prevent a strict `Content-Security-Policy`.
   - *Recommendation:* Pass `{}` from `logoutRequest()` so all `POST` endpoints require `application/json`, externalize the `landing.html` inline module script/styles, and add `Content-Security-Policy` + `Strict-Transport-Security` (in production) to both `server/app.js` and `vercel.json`.
4. **Harden Session Secret Check, Limiter Persistence (`O-04`), & Client Auth Sync (`server/app.js`, `server/middleware/login-limit.js`, `public/js/session.js`):**
   - *Recommendation:* Enforce `sessionSecret.length >= 32` when `NODE_ENV === 'production'`; back the login limiter with a lightweight PostgreSQL table (`login_attempts`) so Vercel serverless instances share brute-force counters; and validate `sessionStorage` on protected page boot (`my-bookings.html`, `staff.html`) with a non-blocking `getMe()` check so expired cookies redirect immediately.
5. **Reject Repeated Query Keys Explicitly (`server/routes/equipment.js`):**
   - *Recommendation:* Return `400 Bad Request` if `Array.isArray(req.query.search)` or `Array.isArray(req.query.category)` instead of silently falling back to `''`.

### 3.2 UX Parity & Workflow Consistency

6. **Align Client-Side Validation with Server Rules (`public/js/staff.js`, `public/js/booking-form.js`, `public/js/manage-equipment.js`):**
   - *Recommendation:* Enforce `reason.length >= 3 && reason.length <= 300` inside `staff.js` *before* calling `dom.dialog.close()` (preventing modal dismissal on 2-character rejections), add `start > now` and `7-day` checks to `booking-form.js` `clientErrors()`, enforce `<= 100` / `<= 500` bounds in `manage-equipment.js`, and clear `#login-note` when `state.loadError` is set in `booking-form.js`.
7. **Handle Existing Bookings When Marking Equipment Under Maintenance (`PUT /api/equipment/:id`):**
   - *Recommendation:* Surface a clear non-breaking count/warning in `manage-equipment.html` (or an informational field in the `PUT` response) when an item being placed `under_maintenance` still has upcoming `Pending` or `Approved` bookings so lab staff know to review or reject affected slots.

### 3.3 Performance, Serverless Efficiency & Operations

8. **Bypass Session Middleware & Add Cache Headers for `/vendor/three*` (`server/app.js`, `vercel.json`):**
   - *Current behavior:* On Vercel (`vercel.json`) and locally (`server/app.js`), requests to `/vendor/three/*` pass through `express-session` (`PgStore`) and are served without explicit `maxAge` caching.
   - *Recommendation:* Mount `express.static` for `/vendor/three` and `/vendor/three-addons` **before** `app.use(session(...))` with `{ maxAge: '7d', immutable: true }` (or set `Cache-Control` headers for `/vendor/(.*)` in `vercel.json`) so static Three.js assets never touch the session middleware or PostgreSQL pool and are cached by browsers across serverless cold starts.
9. **Optimize `BUSY_JOIN`, Add Targeted Indexes & Optional Pagination (`db/schema.sql`, `server/routes/equipment.js`, `server/routes/bookings.js`):**
   - *Recommendation:*
     - Replace the global `LEFT JOIN (SELECT DISTINCT equipment_id FROM bookings ...)` on `GET /api/equipment/:id` with a correlated `EXISTS (SELECT 1 FROM bookings b WHERE b.equipment_id = e.id AND b.status = 'Approved' AND b.start_time <= now() AND b.end_time > now())` so single-item lookups don't scan all busy items.
     - Add partial and student indexes:
       ```sql
       CREATE INDEX idx_bookings_active_window
         ON bookings (equipment_id, start_time, end_time)
         WHERE status IN ('Pending', 'Approved');
       CREATE INDEX idx_bookings_student_id
         ON bookings (student_id, id DESC);
       ```
     - Support optional `?limit=` and `?offset=` on `GET /api/bookings` and `GET /api/bookings/mine` so multi-semester history does not inflate response payloads.
10. **Pool Timeouts, Graceful Shutdown & CI Pipeline (`server/db.js`, `server/index.js`, `O-07`):**
    - *Recommendation:* Configure explicit `connectionTimeoutMillis` and `idleTimeoutMillis` on `new Pool(...)` in `server/db.js` (improving resilience with Neon's auto-suspend wakeups), add `SIGINT`/`SIGTERM` handlers in `server/index.js` (`server.close()` + `getPool().end()`), and add a GitHub Actions workflow running `npm test`, `tests/pg/constraints-check.js`, `tests/pg/concurrency-check.js`, and `npm run check:e2e` against a PostgreSQL service container on every PR.
