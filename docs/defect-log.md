# Defect Log

## D-01: Equipment detail facts stack instead of label/value columns (M2)

**Found:** 6 Dec 2026, during the M1 phone-width check of `equipment.html`.

**Symptom:** On the equipment detail page, "Category", "Location" and "Description" each sit on their own line above their value. On the catalog cards the same facts show as two columns (label left, value right).

**Evidence before:** `evidence/ui/defect-01-detail-dl-before.jpg`

**Diagnosis:**
1. In DevTools the detail `<dl>` had `display: block`, while the catalog card `<dl>` had `display: grid`.
2. The grid rule in `public/css/styles.css` is `.equipment-card dl { display: grid; ... }`, a descendant selector: it only matches a `<dl>` *inside* an element with class `equipment-card`.
3. On the detail page the class was put on the `<dl>` itself (`<dl class="equipment-card">`), so the selector never matched. The browser default (`display: block`, `dd` indented) was used instead.

**Root cause:** class used on the wrong element; the CSS selector and the markup did not agree.

**Fix:** gave the detail list its own class `meta-list` and added it to the same rules:
`.equipment-card dl, .meta-list { display: grid; grid-template-columns: auto 1fr; ... }`

**Evidence after:** `evidence/ui/defect-01-detail-dl-after.jpg`. Computed style of `.meta-list` is now `display: grid` with two columns.

**Regression check:** catalog cards on `index.html` still show the same two-column facts at 375 px and 1440 px.

## D-03: Booking form offered for an item under maintenance (M4)

**Found:** 6 Dec 2026, by the keyboard-only journey in `tests/browser/keyboard-check.js`. The first equipment link in the catalog is the Analog Oscilloscope (under maintenance), and the script reached and submitted its booking form.

**Symptom:** `equipment.html?id=4` shows the "Under maintenance" badge and, next to it, a working booking form. A student can fill it in and only learns after submitting that the request is refused (409).

**Evidence before:** `evidence/quality/keyboard-before-D03.txt`

**Diagnosis:** the server rule exists (`server/routes/bookings.js`, `under_maintenance` -> 409, covered by the API test "J2: item under maintenance is 409"). In `public/js/booking-form.js` the form is hidden only for staff users and for a load error; `renderEquipment()` never looked at `eq.status`.

**Root cause:** the front end did not mirror a server-side business rule.

**Fix:** `renderEquipment()` hides the form and shows "This item is under maintenance and cannot be booked right now." when `eq.status === 'maintenance'`. The server check stays, since the front end can be bypassed.

**Evidence after:** `evidence/ui/defect-03-maintenance-after.png`; keyboard journey now ticks "available only" and books an available item.

**Regression check:** axe scan of the detail page still 0 violations; available items still show the form (keyboard journey step 3).
