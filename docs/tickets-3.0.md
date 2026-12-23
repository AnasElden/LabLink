# LabLink 3.0: tickets

Goal: a student sees when an item is free without opening it, and lab staff see what is late without searching.

What we took from existing products:
- [Cheqroom](https://cheqroom.com/features/equipment-scheduling-software): one calendar of what is booked, free, or needs attention; overdue items stand out.
- [LibCal](https://www.springshare.com/libcal/): the catalog itself is where you reserve.
- [MIDAS](https://mid.as/features/booking-alternatives): when a slot is taken, offer another one that can be used directly.
- [Cal.com](https://cal.com/help/bookings/host-reschedule-busy-slots.md): show busy times, don't hide them.

| # | Ticket | Done when |
|---|---|---|
| T0 | Switching role loses a change that is still being sent | The demo check delays an approval, switches at once, and still sees Approved |
| T1 | New visual base | One stylesheet, flat surfaces, plain headings, no slogans; axe finds 0 problems |
| T2 | Week board: the equipment list shows seven days of bookings per item | Previous/next week work, a free day opens the booking form with that day filled in |
| T2b | An item that is not back in time must not look available | Status is Overdue until staff mark it returned |
| T3 | Booking page warns about a clash before sending and offers the next free slot | One click fills in the free slot, and the server accepts it |
| T4 | Staff desk: late items first, counts per status | Overdue bookings are on top, with how late they are |
| T4b | My bookings: add an approved booking to a calendar | The .ics file has the right times |
| T5 | Landing page shows the real board, no invented quotes | The board comes from the API |
| T6 | Tests, docs and screenshots match | All checks pass with demo mode on and off |

Not in 3.0: email reminders (needs a mail service), QR labels, several items in one request.
