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
