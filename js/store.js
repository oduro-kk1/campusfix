/* Data layer. Everything lives in localStorage, so this file is the one to
   replace with calls to the Spring Boot API later. */
'use strict';

const DB_KEY = 'campusfix.db.v1';
const CATEGORIES = ['Electrical', 'Plumbing', 'Furniture', 'Sanitation', 'Other'];
const STATUS = { pending: 'Pending', progress: 'In progress', resolved: 'Resolved' };
const ROLES = { reporter: 'Reporter', technician: 'Technician', admin: 'Administrator' };
const HOUR = 3600e3, DAY = 24 * HOUR;

/* Names used before the real buildings were added; saved reports are moved over. */
const RENAMED = {'Library': 'Prempeh II Library', 'Science Block': 'Aboagye Menyeh Complex', 'Lecture Hall 1': 'E.O. Asare Auditorium', 'Lecture Hall 2': 'Saarah Mensah Auditorium', 'Engineering Block': 'Petroleum Building', 'Administration Block': 'University Administration Building', 'Computer Lab': 'KNUST Library Mall', 'Student Centre': 'Michael Nyame Social Centre', 'Hall of Residence A': 'Unity Hall', 'Sports Complex': 'Hale and Hearty Sports Facility'};

/* Reporters need a student email and administrators any KNUST email. Technicians are often outside
   workers, so they may use any. The sample accounts are older than this rule and keep example.edu. */
const EMAIL_RULES = { reporter: [/@st\.knust\.edu\.gh$/i, 'Use your student email, ending in @st.knust.edu.gh.'], admin: [/@(st\.)?knust\.edu\.gh$/i, 'Use a KNUST email, ending in @knust.edu.gh or @st.knust.edu.gh.'] };
const usernameFor = name => {
  const base = name.normalize('NFD').toLowerCase().match(/[a-z0-9]+/g)?.join('.') || 'user', used = new Set([...db.users, ...db.pending].map(u => u.username));
  let n = 1, out = base;
  while (used.has(out)) out = base + ++n;
  return out;
};
const personalEmail = name => name.toLowerCase().replace(' ', '.') + '@example.com';

function seed() {
  const now = Date.now();
  const u = (id, name, role, trade) =>
    ({ id, name, email: role === 'technician' ? personalEmail(name) : id + '@example.edu', password: 'campus123', role, trade, prefs: { email: true, shortcuts: true } });
  const users = [
    u('ama', 'Ama Mensah', 'reporter'), u('kofi', 'Kofi Addo', 'reporter'), u('akosua', 'Akosua Frimpong', 'reporter'),
    u('admin', 'Abena Sarpong', 'admin'),
    u('kwame', 'Kwame Boateng', 'technician', 'Plumbing'),
    u('efua', 'Efua Owusu', 'technician', 'Electrical'),
    u('kojo', 'Kojo Mensah', 'technician', 'General'),
  ];
  const E = 'Electrical', P = 'Plumbing', F = 'Furniture', S = 'Sanitation';
  const rows = [
    [284, 'Leaking tap', P, 'Aboagye Menyeh Complex', 'ground floor', 'progress', 'ama', 'kwame', 1, 'Tap continues running after closing it.'],
    [283, 'Broken chair', F, 'Prempeh II Library', '', 'pending', 'ama', null, 2, 'One back leg has snapped. The chair is by the front windows.'],
    [281, 'Faulty light', E, 'E.O. Asare Auditorium', '', 'resolved', 'ama', 'efua', 4, 'The light above the lectern flickers constantly.'],
    [280, 'Overflowing bins', S, 'Michael Nyame Social Centre', 'food court', 'pending', 'kofi', null, 5, 'All three bins are full and spilling onto the floor.'],
    [279, 'Dead wall sockets', E, 'KNUST Library Mall', 'back row', 'progress', 'akosua', 'efua', 6, 'Four sockets in a row have no power.'],
    [278, 'Blocked sink', P, 'Unity Hall', 'second floor', 'pending', 'kofi', 'kwame', 7, 'Water drains very slowly and backs up.'],
    [277, 'Wobbly desks', F, 'Saarah Mensah Auditorium', '', 'progress', 'akosua', 'kojo', 8, 'Desks in the third row have loose bolts.'],
    [276, 'Ceiling fan not working', E, 'Saarah Mensah Auditorium', '', 'progress', 'kofi', 'efua', 9, 'The middle fan does not turn at any speed.'],
    [275, 'Toilet not flushing', P, 'Prempeh II Library', 'first floor', 'resolved', 'akosua', 'kwame', 10, 'The handle moves but no water comes through.'],
    [274, 'Projector has no power', E, 'Petroleum Building', 'room 12', 'pending', 'akosua', null, 11, 'The projector shows no lights when switched on.'],
    [273, 'Washroom needs cleaning', S, 'Aboagye Menyeh Complex', 'first floor', 'progress', 'kofi', 'kojo', 12, 'The washroom has not been cleaned for days.'],
    [272, 'Low water pressure', P, 'Unity Hall', 'third floor', 'pending', 'kofi', 'kwame', 13, 'Showers only trickle in the morning.'],
    [271, 'Corridor lights out', E, 'University Administration Building', 'ground floor', 'progress', 'akosua', 'efua', 14, 'Half of the corridor is dark in the evening.'],
    [270, 'Broken door handle', F, 'University Administration Building', 'room 4', 'resolved', 'akosua', 'kojo', 15, 'The handle comes off when the door is opened.'],
    [269, 'Burst pipe', P, 'Hale and Hearty Sports Facility', 'changing room', 'resolved', 'kofi', 'kwame', 16, 'Water is spraying from a joint near the lockers.'],
    [268, 'Loose socket cover', E, 'Prempeh II Library', 'reading room', 'progress', 'akosua', 'efua', 17, 'The cover is hanging off and wires are visible.'],
    [267, 'Blocked floor drain', S, 'Michael Nyame Social Centre', 'kitchen', 'progress', 'kofi', 'kojo', 18, 'Water pools around the drain after washing up.'],
    [266, 'Torn lecture seats', F, 'E.O. Asare Auditorium', '', 'pending', 'akosua', null, 19, 'Several seats in the front row are torn.'],
    [265, 'Dripping ceiling pipe', P, 'Petroleum Building', 'workshop', 'progress', 'kofi', 'kojo', 20, 'A pipe drips onto the workbench below it.'],
    [264, 'Faulty light switch', E, 'KNUST Library Mall', 'entrance', 'progress', 'kofi', 'efua', 21, 'The switch has to be pressed several times.'],
    [263, 'Missing soap dispensers', S, 'Prempeh II Library', 'first floor', 'pending', 'akosua', null, 22, 'Both dispensers have been removed from the wall.'],
    [262, 'Air conditioner fault', E, 'University Administration Building', 'room 9', 'pending', 'akosua', 'efua', 23, 'The unit blows warm air and makes a loud noise.'],
    [261, 'Shower will not shut off', P, 'Hale and Hearty Sports Facility', 'changing room', 'resolved', 'kofi', 'kwame', 25, 'The end shower runs even when turned off.'],
    [260, 'Cupboard door hanging off', F, 'Aboagye Menyeh Complex', 'lab 2', 'progress', 'akosua', 'kojo', 27, 'The top hinge has come away from the frame.'],
  ];
  rows.push(
    [282, 'Street light is off', E, OUTDOORS, 'left side of the road', 'pending', 'kofi', null, 3, 'The lamp has not come on for three nights, so this part of the road is very dark.', { thing: 'Street light', near: 'Obesse-Jecty Block', pos: { lat: 6.67509, lng: -1.56925 } }],
    [259, 'Lovers’ bench has a broken seat', F, OUTDOORS, 'under the trees', 'progress', 'akosua', 'kojo', 6, 'Two of the wooden slats on the seat have snapped and a nail is sticking out.', { thing: 'Lovers’ bench', near: 'University Administration Building', pos: { lat: 6.67498, lng: -1.57125 } }]);
  const reports = rows.map(([n, title, category, location, spot, status, reporter, tech, ago, description, more]) => {
    const t = now - ago * DAY;
    const activity = [{ type: 'Pending', text: 'Report received', at: t }];
    if (tech) activity.push({ type: 'Assigned', text: 'Technician notified', at: t + 5 * HOUR });
    if (status !== 'pending') activity.push({ type: 'In progress', text: 'Work started', at: t + 9 * HOUR });
    if (status === 'resolved') activity.push({ type: 'Resolved', text: 'Repair completed', at: t + 30 * HOUR });
    return { id: 'CF-0' + n, title, category, location, spot, description, status, reporter, tech, at: t, activity, photo: null, ...more };
  });
  let n = 0;
  const note = (to, title, text, report, ago, read) => ({ id: 'seed' + n++, to, title, text, report, at: now - ago * HOUR, read });
  const notifications = [
    note('ama', 'Report updated', 'CF-0284 is now in progress.', 'CF-0284', 15, false),
    note('ama', 'Report resolved', 'CF-0281 has been resolved.', 'CF-0281', 66, false),
    note('ama', 'Report received', 'CF-0283 is awaiting assignment.', 'CF-0283', 48, true),
    note('admin', 'New report', 'CF-0284 Leaking tap was submitted.', 'CF-0284', 24, false),
    note('admin', 'New report', 'CF-0283 Broken chair needs a technician.', 'CF-0283', 48, false),
    note('admin', 'Report resolved', 'CF-0281 was marked resolved by Efua Owusu.', 'CF-0281', 66, true),
    note('kwame', 'New assignment', 'CF-0278 Blocked sink was assigned to you.', 'CF-0278', 163, false),
    note('kwame', 'New assignment', 'CF-0272 Low water pressure was assigned to you.', 'CF-0272', 307, false),
    note('efua', 'New assignment', 'CF-0262 Air conditioner fault was assigned to you.', 'CF-0262', 547, false),
  ];
  return { users, reports, notifications, messages: [], next: 285 };
}

let db;
function loadDb() {
  try { db = JSON.parse(localStorage.getItem(DB_KEY)); } catch { db = null; }
  if (!db || !db.reports) { db = seed(); saveDb(); }
  db.users.forEach(u => { if (['ama', 'kofi', 'akosua', 'admin', 'kwame', 'efua', 'kojo'].includes(u.id)) u.terms ||= 1; }); // sample people
  db.pending ||= []; db.mail ||= [];
  db.users.forEach(u => { if (['kwame', 'efua', 'kojo'].includes(u.id) && u.email === u.id + '@example.edu') u.email = personalEmail(u.name); }); // sample technicians saved before this rule
  db.users.forEach(u => { if (u.role !== 'reporter' && !u.username) u.username = usernameFor(u.name); });
  db.reports.forEach(r => { r.location = RENAMED[r.location] || r.location; });
}
function saveDb() {
  try { localStorage.setItem(DB_KEY, JSON.stringify(db)); return true; }
  catch { return false; }
}
loadDb();

/* The session is per tab, so two roles can be open side by side. */
const session = {
  get user() { return db.users.find(u => u.id === sessionStorage.getItem('campusfix.user') && !u.off) || null; },
  set(id) { ['since', 'brief'].forEach(k => sessionStorage.removeItem('campusfix.' + k)); id ? sessionStorage.setItem('campusfix.user', id) : sessionStorage.removeItem('campusfix.user'); },
};

const net = {
  get lost() { return !navigator.onLine || sessionStorage.getItem('campusfix.offline') === '1'; },
  simulate(on) { on ? sessionStorage.setItem('campusfix.offline', '1') : sessionStorage.removeItem('campusfix.offline'); },
};
/* Reporting is only open around KNUST. A successful check lasts 15 minutes and keeps the
   time, not the position. A real server must repeat this check. */
const here = {
  get demo() { return sessionStorage.getItem('campusfix.demo-place') === '1'; },
  set demo(on) { on ? sessionStorage.setItem('campusfix.demo-place', '1') : sessionStorage.removeItem('campusfix.demo-place'); sessionStorage.removeItem('campusfix.here'); },
  get ok() { return Date.now() - sessionStorage.getItem('campusfix.here') < 15 * 60e3; },
  pass() { sessionStorage.setItem('campusfix.here', Date.now()); },
};
/* Stands in for a server round trip; rejects when the connection is down. */
function request(work) {
  return new Promise((ok, fail) => setTimeout(() => {
    if (net.lost) return fail(new Error('connection'));
    loadDb();
    try { ok(work()); } catch (e) { fail(e); }
  }, 550));
}

const userById = id => db.users.find(u => u.id === id);
const reportById = id => db.reports.find(r => r.id === id);
const technicians = () => db.users.filter(u => u.role === 'technician' && !u.off);
/* Outdoor faults are named by the thing and the building closest to the pin. */
const placeName = r => r.location === OUTDOORS ? `${r.thing} near ${r.near}` : r.location;
const fullLocation = r => placeName(r) + (r.spot ? ', ' + r.spot : '');
const myNotifications = () => db.notifications.filter(n => n.to === session.user.id).sort((a, b) => b.at - a.at);
const unreadCount = () => myNotifications().filter(n => !n.read).length;

function visibleReports(user = session.user) {
  if (user.role === 'admin') return db.reports;
  return db.reports.filter(r => (user.role === 'technician' ? r.tech : r.reporter) === user.id);
}
function notify(to, title, text, report) {
  if (!to) return;
  db.notifications.push({ id: crypto.randomUUID ? crypto.randomUUID() : String(Math.random()), to, title, text, report, at: Date.now(), read: false });
}
const notifyAdmins = (...a) => db.users.filter(u => u.role === 'admin' && !u.off && u.id !== session.user?.id).forEach(u => notify(u.id, ...a));

function createReport(data) {
  if (!here.ok) throw new Error('away');
  if (data.pos ? offCampus(data.pos) > PIN_SLACK : !PLACES[data.location]) throw new Error('That spot is outside KNUST. Pin a place inside the campus.');
  if (data.location === OUTDOORS && !(data.thing && data.near)) throw new Error('Say what needs fixing outdoors.');
  const before = JSON.stringify(db);
  const id = 'CF-' + String(db.next++).padStart(4, '0');
  db.reports.push({ id, ...data, status: 'pending', reporter: session.user.id, tech: null, at: Date.now(),
    activity: [{ type: 'Pending', text: 'Report received', at: Date.now() }] });
  notify(session.user.id, 'Report received', id + ' is awaiting assignment.', id);
  notifyAdmins('New report', `${id} ${data.title} needs a technician.`, id);
  if (!saveDb()) { db = JSON.parse(before); throw new Error('storage'); }
  return id;
}

/* Runs a change on one report and returns a function that undoes it,
   including any notifications the change sent. */
function changeReport(id, change) {
  const old = structuredClone(reportById(id));
  const known = new Set(db.notifications.map(n => n.id));
  change(reportById(id));
  const sent = db.notifications.filter(n => !known.has(n.id)).map(n => n.id);
  if (!saveDb()) {
    db.reports[db.reports.findIndex(r => r.id === id)] = old;
    db.notifications = db.notifications.filter(n => !sent.includes(n.id));
    throw new Error('storage');
  }
  return () => {
    loadDb();
    db.reports[db.reports.findIndex(r => r.id === id)] = old;
    db.notifications = db.notifications.filter(n => !sent.includes(n.id));
    saveDb();
  };
}
function assignReport(id, techId) {
  if (!userById(techId) || userById(techId).off) throw new Error('That technician’s account is no longer active. Choose someone else.');
  return changeReport(id, r => {
    const previous = r.tech;
    r.tech = techId;
    r.activity.push({ type: 'Assigned', text: userById(techId).name + ' notified', at: Date.now() });
    notify(techId, 'New assignment', `${id} ${r.title} was assigned to you.`, id);
    if (previous) notify(previous, 'Task reassigned', `${id} ${r.title} is no longer assigned to you.`, null);
    notify(r.reporter, 'Technician assigned', `${id} has been assigned to a technician.`, id);
  });
}
function setStatus(id, status, extra = {}) {
  const texts = { pending: 'Returned to pending', progress: 'Work started', resolved: 'Repair completed' };
  if (status === 'resolved' && session.user.role === 'technician' && !extra.photo) throw new Error('Take a photo of the finished repair first.');
  return changeReport(id, r => {
    r.status = status;
    if (status !== 'resolved' && userById(r.tech)?.off) r.tech = null; // reopened after its technician left
    r.activity.push({ type: STATUS[status], text: texts[status], note: extra.note, photo: extra.photo, at: Date.now() });
    const line = status === 'resolved' ? `${id} has been resolved.` : `${id} is now ${STATUS[status].toLowerCase()}.`;
    const title = status === 'resolved' ? 'Report resolved' : 'Report updated';
    notify(r.reporter, title, line, id);
    if (r.tech && r.tech !== session.user.id) notify(r.tech, title, line, id);
    notifyAdmins(title, line, id);
  });
}
function addNote(id, note) {
  return changeReport(id, r => r.activity.push({ type: 'Work note', text: note, at: Date.now() }));
}
