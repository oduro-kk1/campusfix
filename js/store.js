/* The data the pages read, and the one way to change it: act(). With a server, act() sends the request and
   gets back what this person may see. Without one, the same rules (js/core.js) run here on data kept in this browser. */
'use strict';

const DB_KEY = 'campusfix.db.v1';
/* Names used before the real buildings were added; saved reports are moved over. */
const RENAMED = {'Library': 'Prempeh II Library', 'Science Block': 'Aboagye Menyeh Complex', 'Lecture Hall 1': 'E.O. Asare Auditorium', 'Lecture Hall 2': 'Saarah Mensah Auditorium', 'Engineering Block': 'Petroleum Building', 'Administration Block': 'University Administration Building', 'Computer Lab': 'KNUST Library Mall', 'Student Centre': 'Michael Nyame Social Centre', 'Hall of Residence A': 'Unity Hall', 'Sports Complex': 'Hale and Hearty Sports Facility'};


let db;
const EMPTY = { board: [], users: [], reports: [], notifications: [], pending: [], version: 0 };
function loadDb() {
  if (API) return db ||= EMPTY;
  try { db = JSON.parse(localStorage.getItem(DB_KEY)); } catch { db = null; }
  if (!db || !db.reports) { db = seed('campus123'); saveDb(); }
  /* Bring data saved by earlier versions up to date. */
  db.pending ||= []; db.resets ||= []; db.messages ||= [];
  const samples = ['ama', 'kofi', 'akosua', 'admin', 'kwame', 'efua', 'kojo'];
  db.users.forEach(u => {
    if (samples.includes(u.id)) u.terms ||= 1;
    if (['kwame', 'efua', 'kojo'].includes(u.id) && u.email === u.id + '@example.edu') u.email = personalEmail(u.name);
    if (u.role !== 'reporter') u.username ||= u.name.toLowerCase().replace(/ /g, '.');
  });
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
  get token() { return sessionStorage.getItem('campusfix.token'); },
  set(id) {
    ['since', 'brief', 'new'].forEach(k => sessionStorage.removeItem('campusfix.' + k));
    if (id) return sessionStorage.setItem('campusfix.user', id);
    if (API && this.token) { call('do/logout', {}).catch(() => {}); db = { ...EMPTY, board: db.board }; }
    ['user', 'token'].forEach(k => sessionStorage.removeItem('campusfix.' + k));
  },
};

const net = {
  down: false, // the server did not answer last time
  get lost() { return !navigator.onLine || sessionStorage.getItem('campusfix.offline') === '1'; },
  simulate(on) { on ? sessionStorage.setItem('campusfix.offline', '1') : sessionStorage.removeItem('campusfix.offline'); },
};
/* Reporting is only open around KNUST. A successful check lasts 15 minutes and keeps the
   time, not the position. The server checks the pin itself, but cannot know where a phone really is. */
const here = {
  get demo() { return sessionStorage.getItem('campusfix.demo-place') === '1'; },
  set demo(on) { on ? sessionStorage.setItem('campusfix.demo-place', '1') : sessionStorage.removeItem('campusfix.demo-place'); sessionStorage.removeItem('campusfix.here'); },
  get ok() { return Date.now() - sessionStorage.getItem('campusfix.here') < 15 * 60e3; },
  pass() { sessionStorage.setItem('campusfix.here', Date.now()); },
};

/* ---------- Talking to the server ---------- */
async function call(path, args) {
  const token = session.token;
  let r, body;
  try {
    r = await fetch(`${API}/api/${path}`, { method: args ? 'POST' : 'GET', signal: AbortSignal.timeout(90000), // a sleeping free server takes about a minute to wake
      headers: { ...(args && { 'Content-Type': 'application/json' }), ...(token && { Authorization: 'Bearer ' + token }) }, ...(args && { body: JSON.stringify(args) }) });
    body = await r.json();
  } catch { net.down = true; throw new Error('connection'); }
  net.down = false;
  if (r.ok) return body;
  if (r.status === 401 && token && token === session.token) { sessionStorage.removeItem('campusfix.token'); sessionStorage.removeItem('campusfix.user'); db = { ...EMPTY, board: db.board }; document.dispatchEvent(new Event('signed-out')); }
  throw Object.assign(new Error(body.error || 'Something went wrong. Try again.'), { field: body.field });
}
/* Answers can arrive out of order, so an older copy never replaces a newer one. */
function take(state) {
  if (state.version < db.version && state.me === db.me) return false;
  const full = p => { if (p?.data.startsWith('/')) p.data = API + p.data; };
  state.reports.forEach(r => { full(r.photo); r.activity.forEach(a => full(a.photo)); });
  db = state;
  return true;
}
/* Fetch anything new. True when something changed. */
async function sync() {
  const token = session.token, state = await call('state' + (db.tag ? '?tag=' + db.tag : ''));
  return !state.same && token === session.token && take(state);
}

/* ---------- Changing things ---------- */
const undos = new Map();
async function act(name, args) {
  if (net.lost) throw new Error('connection');
  if (API) {
    const { result, state, token } = await call('do/' + name, args || {});
    if (token) { sessionStorage.setItem('campusfix.token', token); db = { ...EMPTY }; }
    take(state);
    return result;
  }
  loadDb();
  const next = structuredClone(db), outbox = [];
  const env = { id: () => 'u' + [...crypto.getRandomValues(new Uint32Array(4))].map(n => n.toString(36)).join(''), code: () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0'),
    hash: v => v, verify: (v, kept) => kept !== undefined && v === kept, showCode: to => !mailer.live(to), outbox, undos };
  const keep = () => { const was = db; db = next; if (!saveDb()) { db = was; throw new Error('storage'); } };
  let result;
  try { result = run(next, sessionStorage.getItem('campusfix.user'), name, args, env); } catch (e) { if (e.keep) keep(); throw e; }
  keep(); undos.delete(result.spent);
  for (const m of outbox) {
    if (!mailer.live(m.to)) { if (m.reset) result.code = m.code; continue; }
    result.mailed = await mailer.send(m);
    const p = pendingById(m.pending);
    if (p) { p.mail.state = result.mailed ? 'sent' : 'failed'; saveDb(); if (result.waiting) result.waiting.mail.state = p.mail.state; }
  }
  return result;
}
/* Shows a form as busy while work runs. Without a server there is a short pause, so progress can be seen. */
async function request(work) {
  if (!API) await new Promise(ok => setTimeout(ok, 550));
  if (net.lost) throw new Error('connection');
  return work();
}
/* Changes that can be taken back return a function that does it. */
const undoable = async (name, args) => { const r = await act(name, args); return Object.assign(() => act('undo', { token: r.undo }), { done: r.done }); };
const createReport = async data => { if (!here.ok) throw new Error('Check your location again before sending.'); return (await act('report', data)).id; };
const assignReport = (id, tech, when) => undoable('assign', { id, tech, ...when });
const setStatus = (id, status, extra) => undoable('status', { id, status, ...extra });
const addNote = (id, note) => undoable('note', { id, note });

/* ---------- Reading ---------- */
const userById = id => db.users.find(u => u.id === id);
const reportById = id => db.reports.find(r => r.id === id);
const pendingById = id => db.pending.find(p => p.id === id);
const technicians = () => db.users.filter(u => u.role === 'technician' && !u.off);
/* Every report, but only what anyone may know about it: what, where and how far along. */
const board = () => db.board || db.reports;
const fullLocation = r => placeName(r) + (r.spot ? ', ' + r.spot : '');
const myNotifications = () => db.notifications.filter(n => n.to === session.user.id).sort((a, b) => b.at - a.at);
const unreadCount = () => myNotifications().filter(n => !n.read).length;
function visibleReports(user = session.user) {
  if (user.role === 'admin') return db.reports;
  return db.reports.filter(r => (user.role === 'technician' ? r.tech : r.reporter) === user.id);
}
/* Marking as read shows at once; if saving it fails, the next refresh corrects it. */
function markRead(ids, read) {
  db.notifications.forEach(n => { if (ids.includes(n.id)) n.read = read; });
  act('read', { ids, read }).catch(() => {});
}
