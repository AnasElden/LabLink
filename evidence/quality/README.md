# M4 quality evidence: accessibility

Run against the real app (`npm start`, PostgreSQL 16) on 6 Dec 2026, Windows 11.

| Check | Tool | Chrome 158 | Edge | File |
|---|---|---|---|---|
| WCAG 2.1 A/AA + best practice, 6 pages (landing, catalog, detail, login, My Bookings as student, staff dashboard as staff) | axe-core 4.14 via `tests/browser/a11y-scan.js` | 0 violations | 0 violations | `a11y-axe-chrome.txt`, `a11y-axe-edge.txt` |
| Same scan before fixes | | 2 violations (contrast, heading order) | | `a11y-axe-before-fix.txt` |
| Keyboard only: Tab order, skip link first, visible focus on every stop, student journey (log in, filter, open item, reach and submit the form) | `tests/browser/keyboard-check.js` | pass | pass | `keyboard-check-chrome.txt`, `keyboard-check-edge.txt` |

Re-run:

```
npm start
node tests/browser/a11y-scan.js chrome      # or msedge
node tests/browser/keyboard-check.js chrome
```

Notes
- Pages are scanned with `prefers-reduced-motion: reduce`, so reveal animations do not hide content from the scanner.
- In a date/time field the last Tab stop is the browser's own calendar button. Chrome draws its own focus ring on it
  (`keyboard-date-picker-focus.png`), so the script counts it as visible.
- Firefox is not installed on the test machine; see `docs/open-defects.md`.
- Automated scans find roughly a third of accessibility problems. A screen-reader pass (NVDA) has not been done yet.

Fixed during this step
- Landing testimonials: the avatar initials inherited the muted caption colour (1.5:1). Selector narrowed and
  backgrounds darkened so white initials reach 4.5:1.
- Landing hero: the equipment cards used `<h3>` straight after the `<h1>`. Added a hidden `<h2>Featured equipment</h2>`.
- D-03 (see `docs/defect-log.md`): booking form shown for an item under maintenance.
