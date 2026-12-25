# Issues found and fixed

CampusFix, Group 62. Last updated 25 December 2026.

This is a record of real problems found while building CampusFix, what caused them and how they were fixed. "Group" means a group member noticed the problem while using the site. "Checks" means it was found by the tests run during development, which was done with Claude Code, an AI coding assistant. The code in the last column is the change on GitHub that contains the fix.

## Problems in how the site worked

| No. | Date | Problem | Cause | Fix | Found by | Change |
|---|---|---|---|---|---|---|
| 1 | 24 Dec | The Undo message stayed on the screen after assigning a job. | It paused while the mouse was over it, and it often opened under the mouse. | It closes after 6 seconds, or 12 at most if the mouse is on it, and when the page changes. | Group | `2e95c53` |
| 2 | 24 Dec | The 3D map could fail if it had to load a second time. | A failed first attempt was not cleared. | The map can now safely try again. | Checks | `10a619b` |
| 3 | 24 Dec | A toggle moved, but the word beside it did not change between On and Off. | The button's press animation added a hidden element, and the word was written into that instead of the label. | The word is now written to the label itself. | Group | `d8f6de9` |
| 4 | 25 Dec | Emails arrived without the confirmation code. | The EmailJS template was still the sample one, which used `{{passcode}}`. CampusFix sends `{{code}}`. | The template was replaced and tested with a real email. | Group | EmailJS setting |
| 5 | 25 Dec | An error on the Staff accounts page when approving or declining. | Two parts of the code used the same name, `act`. | One was renamed. | Checks | `06ce4a2` |
| 6 | 25 Dec | Undo could fail if the database had to save a change twice. | The undo record was deleted before the save had finished. | It is now deleted only after the save succeeds. | Checks | `06ce4a2` |
| 7 | 25 Dec | The demo account buttons did not log anyone in. | The open page belonged to a test server that had been switched off. | The working copy was opened, and one press now logs in when no server is used. | Group | `f3cf118` |
| 8 | 25 Dec | One sample job had no deadline. | It was missing from the list of sample deadlines. | It was added, and every assigned sample job was checked. | Checks | `25ec580` |
| 9 | 25 Dec | The server sometimes could not save when run on a Windows computer. | Windows briefly locked the data file. | Saving tries again for about a second. The server tests then passed six times in a row. | Checks | `25ec580` |
| 10 | 25 Dec | Boa answered "Nothing is overdue" when told to set deadlines. | It could only answer questions, and it reacted to the word "deadlines". | Boa now understands instructions to set deadlines, assign reports and send reminders, and asks for approval first. | Group | `25ec580` |
| 11 | 25 Dec | A report sent from a phone did not appear on a computer. | The phone used the main site, which still saved reports on the device. The computer used the new server. | The main site was connected to the server. A group member confirmed it on a phone and a computer. | Group | `f1c1650` |

## Problems in the design and rules

| No. | Date | Problem | Fix | Found by | Change |
|---|---|---|---|---|---|
| 12 | 24 Dec | The first version looked plain and lifeless. | Rebuilt around an interactive campus map, with stronger colours and movement. | Group | `2e95c53` |
| 13 | 24 Dec | Small map blocks were hard to use on a phone. | Large building buttons, taps that pick the nearest building and a full-screen map. | Group | `2e95c53` |
| 14 | 24 Dec | The map showed invented buildings, and anyone anywhere could send a report. | Real KNUST places from OpenStreetMap. Reporters must be on or near campus, and faults must be pinned on it. | Group | `2e95c53` |
| 15 | 24 Dec | There was no way to add technicians or administrators. | A Staff accounts page that only administrators can open. | Group | `d86c1a0` |
| 16 | 24 Dec | Technicians had to use a university email, though many are outside workers. | Technicians can use any email. Reporters and administrators need a KNUST one. | Group | `6fe6417` |
| 17 | 24 Dec | People could sign up without confirming their email. | A 6-digit code is needed, and an administrator approves each technician. | Group | `10a619b` |
| 18 | 25 Dec | The confirmation code was shown on the page, so it proved nothing. | Codes are now sent to the person's email. | Group | `f8333dc` |
| 19 | 25 Dec | The floating Report an issue button covered the end of some pages. | Space was added below each page, and the button hides near map controls. | Checks | `f3cf118` |
| 20 | 25 Dec | Dates in the printed summary split across two lines. | Dates now stay whole, and the layout was checked in a PDF. | Checks | `25ec580` |

## Tests

- **Server:** 9 automatic tests, all passing on 25 December. They cover sharing a report between devices, what each role may see and do, checking reports, sign up and password reset, wrong codes, technician approval, undo, deadlines and password guessing. Run them with `npm test` in the `server` folder.
- **Website:** the main pages were checked for each role at phone and desktop sizes, including a narrow 320-pixel phone.
- **Real devices:** a report sent from a phone appeared on a computer through the live server.

## Known limits

- The site trusts the location the phone gives, so someone technical could fake it.
- The free server sleeps after 15 minutes without visitors, and the next visit takes about a minute.
- Alerts appear only inside CampusFix. Only account and password codes are emailed.
- Most building heights on the 3D map are estimates.
- The sample reports are invented, although they use real building names.

## Group testing

Each member tests a part they did not build and adds what they find. Leave nothing out, even if it is small.

| Date | Tested by | Phone or computer | What was tested | Problem found | Fixed? |
|---|---|---|---|---|---|
| | | | | | |
| | | | | | |
| | | | | | |
| | | | | | |
| | | | | | |

Things to try: taking a photo with a real camera, pinning a fault while standing beside it, dragging the pin, directions, the technician's repair photo, printing the summary, and signing up with a student email.
