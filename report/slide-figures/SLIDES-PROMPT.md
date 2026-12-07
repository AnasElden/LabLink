# Prompt for generating the LabLink slides

Paste everything between the two lines into your slide tool (Gamma, Canva Magic Design, PowerPoint
Copilot, ChatGPT, etc.). Then insert the figures from this folder where each slide says **[FIGURE: …]**.

---

Create a 12-slide presentation for a university course project. Use a 16:9 format and a clean, modern,
academic style.

**Context.** LabLink is a lab equipment booking web app built for the course CSE5531/CSE362c, Web
Design Concepts (Dr. Ahmed Ayoub), Department of Computer Systems Engineering, MSA University, Fall 2026,
Lecture Group C. The team is Anas Abduallah Mostafa Ali (team leader) and Kareem Sany Zaky. The talk
is 7 minutes and is followed by a live demo, so slides must be light: at most 5 short bullets per
slide, no paragraphs, large readable text (body text 20 pt or larger).

**Design.**
- Colours: deep navy #1F4E79 for titles and accents, MSA gold #C9973B for small highlights only,
  white or very light grey (#F4F6F9) backgrounds, dark grey #333333 text. Green #2E7D32 for
  "pass" numbers and red #B3261E for problems.
- Font: a clean sans-serif (Calibri, Segoe UI or Inter).
- Screenshots go in rounded frames with a soft shadow. Leave enough empty space around them, and do
  not crop off the app's header.
- No stock photos, no clip-art, no emojis. Use simple line icons only where they help.
- Put a small slide number and the word "LabLink" in the footer.
- Do not invent any numbers, features or results. Use only the facts below.

**Slides.**

1. **Title.** "LabLink: Lab Equipment Booking System". Subtitle: "Final project presentation".
   Names, course, supervisor, MSA University, Fall 2026. [FIGURE: 00-msa-logo.png across the top]
   [FIGURE: 01-landing.png as a faded background image or a framed image on the right]

2. **The problem.**
   - Students request lab equipment in person or on WhatsApp.
   - Nobody can see what is free right now.
   - Two students can book the same kit for the same hours.
   - Staff keep no record of decisions or returns.

3. **Our solution and the three journeys.** Show three cards:
   - J1 Browse: search, category filter, "available only", empty state.
   - J2 Book: a student requests a time slot, and the server validates it.
   - J3 Review: staff approve, reject with a reason, or mark returned.

   Below the cards add this line: "Plus staff equipment management: add, edit, delete."

4. **System structure.** [FIGURE: 12-diagram-architecture.png, large and centred]
   Caption: "One Express server serves the pages and the REST API. All data lives in PostgreSQL."
   Small tag line: "HTML/CSS/JavaScript · Node.js + Express · PostgreSQL".

5. **J1: Browse the catalog.** [FIGURE: 02-catalog-search.png, large]
   [FIGURE: 03-catalog-empty.png, small, labelled "No results → clear empty state"]
   Caption: "Live status: Available, Booked now, Under maintenance."

6. **J2: Request a booking.** [FIGURE: 04-booking-form-errors.png on the left]
   [FIGURE: 05-my-bookings.png on the right]
   Server rules, shown as small chips: "start in the future", "end after start", "max 7 days",
   "purpose 10–300 characters", "no overlap → 409".

7. **J3: Staff review.** [FIGURE: 06-staff-dashboard.png] [FIGURE: 07-staff-reject-dialog.png]
   [FIGURE: 13-diagram-booking-status.png as a strip across the bottom]
   Caption: "Every decision stores who made it and when."

8. **Equipment management and responsive design.** [FIGURE: 08-manage-equipment.png, large]
   [FIGURE: 09-catalog-phone.png, as a phone mockup at the side]
   - Full CRUD for staff.
   - An item that has bookings cannot be deleted (409), so history stays intact.
   - Works from 375 px phones to 1440 px desktops.

9. **No double booking: the business rule.** Show one big statement:
   "10 requests at the same moment for the same slot → exactly 1 accepted (201), 9 refused (409),
   in 5 out of 5 rounds on real PostgreSQL."
   Small text: "A transaction locks the equipment row (SELECT … FOR UPDATE) before checking for an overlap."
   [FIGURE: 14-diagram-data-model.png, small, at the bottom]

10. **Quality and security in numbers.** Four big number tiles:
    - "39/39" unit + API tests
    - "20/20" browser checks in Chrome and Edge
    - "0" accessibility violations on 7 pages
    - "13" security threats, each with a control and evidence (57 checks)

    One line under the tiles: "Role checks on the server · bcrypt passwords · parameterised SQL ·
    stored HTML never runs · login limit (5 tries / 15 min)".

11. **What our evidence taught us.** Two columns.
    - Left, "D-02: a restart that wasn't": we believed a booking survived a server restart, but the old
      process never stopped. Fix: /health now reports the process start time and PID; a new PID proves
      a real restart.
    - Right, "D-05: an invisible Log in link": white text on a white header, which the accessibility scan
      put under "needs review". [FIGURE: 10-defect-05-before.png above 11-defect-05-after.png]

    Bottom line, in navy: "Lesson: ask what a check would show if the claim were false."

12. **Limitations, next steps and submitted version.**
    - Next: Firefox/Safari and screen-reader testing; a Content-Security-Policy; a database-level overlap
      constraint; the login limit stored in the database.
    - Live site: lablink-nine-rho.vercel.app (Vercel + Neon PostgreSQL, free plans).
    - Submitted version: Git tag v1.0.3, github.com/AnasElden/LabLink.
    - Then a large "Thank you. Questions?"

**Speaker notes.** Add 2–3 sentences of speaker notes to each slide. Anas presents slides 1–4, 9 and 11;
Kareem presents slides 5–8, 10 and 12.

---

## Figures in this folder

| File | Use on slide |
|---|---|
| `00-msa-logo.png` | 1 (title) |
| `01-landing.png` | 1 (background or side image) |
| `02-catalog-search.png` | 5 |
| `03-catalog-empty.png` | 5 |
| `04-booking-form-errors.png` | 6 |
| `05-my-bookings.png` | 6 |
| `06-staff-dashboard.png` | 7 |
| `07-staff-reject-dialog.png` | 7 |
| `08-manage-equipment.png` | 8 |
| `09-catalog-phone.png` | 8 |
| `10-defect-05-before.png`, `11-defect-05-after.png` | 11 |
| `12-diagram-architecture.png` | 4 |
| `13-diagram-booking-status.png` | 7 |
| `14-diagram-data-model.png` | 9 |

The screenshots are 2x resolution (2560 px wide) and the diagrams are 300 dpi, so they stay sharp on a
projector. The screenshots come from the demo database (`npm run db:demo`), so they contain no real
student data.
