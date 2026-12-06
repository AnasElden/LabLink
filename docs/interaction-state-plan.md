# Interaction and State Plan (M1)

Each page has one JavaScript module that owns a single `state` object. Every user event updates `state`, derived data is computed from it, and one `render()` function redraws the page from `state`. The DOM is never treated as the source of truth.

```
event  ->  update state  ->  derive data  ->  render()  ->  updated interface
```

Shared code lives in `public/js/api.js` (fetch wrapper, JSON errors) and `public/js/session.js` (current user, role, logout).

## Catalog: `index.html` / `js/catalog.js` (J1)

| State | Type | Set by |
|---|---|---|
| `items` | array from `GET /api/equipment` | page load, filter change |
| `filters` | `{ search, category, available }` | search input (debounced 300 ms), category select, checkbox |
| `loading` | boolean | before/after fetch |
| `error` | string or null | failed fetch |

Derived: `count = items.length`, `isEmpty = !loading && count === 0`.
Render: cards list, "Showing N items" (aria-live), empty state "No equipment found", error alert.
Filters are mirrored in the URL query string so a filtered view can be shared and survives reload.

## Equipment detail and booking form: `equipment.html` / `js/booking-form.js` (J2)

| State | Type | Set by |
|---|---|---|
| `equipment` | object | page load (`GET /api/equipment/:id`) |
| `upcoming` | array of bookings | page load |
| `form` | `{ start_time, end_time, purpose }` | input events |
| `fieldErrors` | `{ field: message }` | client checks on submit, server `400` response |
| `submitting` | boolean | submit start/end, disables the button |
| `result` | `{ type: 'success' or 'error', message }` | server response |

Derived: `purposeLength`, `durationHours`, `canSubmit = !submitting`.
Responses: `201` shows "Booking #ID sent" and resets the form; `400` maps errors to fields; `409` shows the overlap message; `401` sends the user to login.
Client checks are only for convenience. The server repeats every check.

## My Bookings: `my-bookings.html` / `js/my-bookings.js` (J2, J3 student side)

| State | Type | Set by |
|---|---|---|
| `bookings` | array (`GET /api/bookings/mine`) | page load, after cancel |
| `busyId` | id or null | cancel click |
| `message` | string | result of cancel |

Derived: Cancel button shown only when `status === 'Pending'`.

## Staff dashboard: `staff.html` / `js/staff.js` (J3)

| State | Type | Set by |
|---|---|---|
| `statusFilter` | Pending, Approved, Rejected or Returned | tab buttons (`aria-pressed`) |
| `bookings` | array (`GET /api/bookings?status=...`) | load, tab change, after an action |
| `rejecting` | booking id or null | Reject click opens the dialog |
| `rejectReason` | string | dialog textarea |
| `busyId` | id or null | while a PATCH is in flight |
| `message` | string | action result |

Derived: available actions per row: Pending gives Approve and Reject, Approved gives Mark returned, all others give none.
Actions call `PATCH /api/bookings/:id/status`. `403` or `401` shows an access message, `400` shows the invalid-transition message.

## Login: `login.html` / `js/login.js`

State: `form`, `fieldErrors`, `submitting`, `error`. On success the server sets a session cookie; students go to the catalog and staff go to the dashboard.

## Status labels

| Status | Badge class | Meaning |
|---|---|---|
| Available | `available` | no current approved booking |
| Booked | `booked` | an approved booking covers now |
| Under maintenance | `maintenance` | `under_maintenance = true` |
| Pending / Approved / Rejected / Returned / Cancelled | same name in lower case | booking status |
