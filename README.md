# CampusFix

Report, track and resolve maintenance faults on the KNUST campus. A course project by Group 62.

- Reporters pin a fault on the map and add a photo, indoors or outdoors (street lights, benches, walkways).
- Administrators assign technicians, with help from a rule-based assistant, and manage staff accounts.
- Administrators print or save a maintenance summary for any period: finished, in progress and waiting. Reporters are never named in it.
- Each assigned job has a deadline set by urgency. Technicians can ask for more time, and overdue jobs are flagged.
- Reporters earn points when their faults are fixed. If a fault has no attention for two weeks, a button unlocks that lets them press for action.
- Technicians get directions, start the work and mark it resolved with a photo of the repair.
- Students sign up with an @st.knust.edu.gh email and confirm it with an emailed code. Technicians send a request that an administrator approves. A forgotten password is reset with an emailed code.
- Everyone agrees to terms and conditions for their role.

## How it is built

| Part | Where | What it does |
|---|---|---|
| Website | `index.html`, `css`, `js` | Plain HTML, CSS and JavaScript, with nothing to build |
| Rules | `js/core.js` | Who may do what. The server and the browser run this same file |
| Server | `server/index.js` | Node.js. Accounts, sessions, limits, photos and email |
| Storage | `server/storage.js` | PostgreSQL, or a file when there is no database |

`js/config.js` holds the server's address. While it is empty the website keeps everything in one browser and shares nothing between devices.

## Change it

After changing a file in `css` or `js`, raise every `?v=` number in `index.html` (find and replace `?v=6` with `?v=7`, and so on). Otherwise browsers can show the old version for up to 10 minutes.

## Run it

Install Node.js 20 or newer, then:

    cd server
    npm install
    npm start

Open http://localhost:5170. The password for the example people is printed the first time it starts. To start over, stop the server and delete `server/data`.

`npm test` starts a real server and checks it as several phones at once.

## Settings

`DATABASE_URL`, `DEMO_PASSWORD`, `EMAILJS_SERVICE`, `EMAILJS_TEMPLATE`, `EMAILJS_PUBLIC_KEY`, `EMAILJS_PRIVATE_KEY`, `SITE_ORIGINS`. They are explained at the top of `server/index.js`. `render.yaml` sets up the server on Render. Never commit a private key, database address or password.

The people and reports CampusFix starts with are examples.

Map data © OpenStreetMap contributors, by way of OpenFreeMap. Imagery © Esri, Maxar, Earthstar Geographics.
