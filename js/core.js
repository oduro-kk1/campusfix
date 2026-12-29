/* The rules of CampusFix: who may do what, and what happens when they do.
   The server (server/index.js) and the browser-only version (js/store.js) both run this same file.
   run() changes the db it is given, so callers pass a copy and keep it only if nothing was refused. */
'use strict';

const CATEGORIES = ['Electrical', 'Plumbing', 'Furniture', 'Sanitation', 'Other'];
const TRADES = ['Electrical', 'Plumbing', 'Furniture', 'Sanitation', 'General'];
const STATUS = { pending: 'Pending', progress: 'In progress', resolved: 'Resolved' };
const ROLES = { reporter: 'Reporter', technician: 'Technician', admin: 'Administrator' };
const HOUR = 3600e3, DAY = 24 * HOUR;
const CODE_MINUTES = 15, INVITE_DAYS = 7, MAX_TRIES = 5, RESEND_SECONDS = 30, UNDO_MINUTES = 2;

/* Reporters need a student email and administrators any KNUST email. Technicians are often outside
   workers, so they may use any. The example people are older than this rule and keep example.edu. */
const EMAIL_RULES = { reporter: [/@st\.knust\.edu\.gh$/i, 'Use your student email, ending in @st.knust.edu.gh.'], admin: [/@(st\.)?knust\.edu\.gh$/i, 'Use a KNUST email, ending in @knust.edu.gh or @st.knust.edu.gh.'] };
const personalEmail = name => name.toLowerCase().replace(' ', '.') + '@example.com';
/* Nothing can be delivered to these, so their sign-up codes are shown on the page instead. */
const unreachable = email => /@example\.(com|edu)$/i.test(email);
/* Deadlines. The administrator picks how urgent a job is, and it falls due at 6 pm so nobody is pushed to work at night.
   Ghana keeps GMT all year, so UTC hours are campus hours. */
const URGENCY = { urgent: ['Urgent', 1], normal: ['Normal', 3], low: ['Low', 7] };
const DANGER = /\b(wires?|sparks?|sparking|smoke|burning|shock|fire|exposed|gas leak|burst|flood(?:ed|ing)?)\b/i;
const suggestUrgency = r => DANGER.test(r.title + ' ' + r.description) ? 'urgent' : r.category === 'Furniture' ? 'low' : 'normal';
const EVENING = 18, WARN_HOURS = 12, MAX_AHEAD = 60;
const dueIn = (days, now = Date.now()) => new Date(now).setUTCHours(24 * days + EVENING, 0, 0, 0);
const isLate = (r, now = Date.now()) => !!r.due && r.status !== 'resolved' && now > r.due;
/* 'soon' or 'late' when somebody should be told about a deadline and has not been yet. */
const noticeFor = (r, now = Date.now()) => !r.tech || !r.due || r.status === 'resolved' ? '' : now > r.due ? (r.told === 'late' ? '' : 'late') : r.due - now < WARN_HOURS * HOUR && !r.told ? 'soon' : '';
/* Points are counted from the reports themselves, so reopening one takes its points back. */
const POINTS = 10;
const pointsOf = (db, id) => POINTS * db.reports.filter(r => r.reporter === id && r.status === 'resolved').length;
/* A reporter may press for action once a fault has had no attention for two weeks, and again two weeks after that.
   Being given a technician counts as attention. Reminders and moved deadlines do not, because nobody has worked on it. */
const PRESS_DAYS = 14, ATTENTION = ['Assigned', 'In progress', 'Work note', 'More time requested', 'Resolved'];
const attendedAt = r => Math.max(r.at, ...r.activity.filter(a => ATTENTION.includes(a.type)).map(a => a.at));
const pressAt = r => Math.max(attendedAt(r), r.pressed || 0) + PRESS_DAYS * DAY;
const isPressed = r => r.status !== 'resolved' && r.pressed > attendedAt(r);
/* Outdoor faults are named by the thing and the building closest to the pin. */
const placeName = r => r.location === OUTDOORS ? `${r.thing} near ${r.near}` : r.location;

/* The example people and reports a new CampusFix starts with. The password is already hashed on the server. */
function seed(password) {
  const now = Date.now();
  const u = (id, name, role, trade) =>
    ({ id, name, email: role === 'technician' ? personalEmail(name) : id + '@example.edu', password, role, trade, terms: 1, prefs: { shortcuts: true }, ...(role !== 'reporter' && { username: name.toLowerCase().replace(' ', '.') }) });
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
    [258, 'Broken shower head', P, 'Unity Hall', 'first floor', 'pending', 'ama', 'kwame', 30, 'The shower head in the second cubicle has cracked, so water sprays sideways onto the floor.'], // left alone long enough to show the pressure button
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
    const r = { id: 'CF-0' + n, title, category, location, spot, description, status, reporter, tech, at: t, activity, photo: null, ...more };
    if (tech) {
      const days = { 284: 1, 279: 2, 278: 2, 277: 3, 276: 1, 273: 0, 272: 4, 271: -2, 268: 1, 267: -1, 265: 2, 264: 5, 262: 2, 260: 6, 259: 4, 258: -26 }[n], last = activity.at(-1);
      Object.assign(r, { urgency: suggestUrgency(r), due: status === 'resolved' ? dueIn(n === 270 ? 0 : 3, t) : dueIn(days, now) });
      if (status === 'resolved') last.due = r.due;
      if (r.due - now < WARN_HOURS * HOUR) r.told = r.due < now ? 'late' : 'soon';
      if (n === 271) { r.ask = { to: dueIn(2, now), reason: 'Waiting for new tubes to be delivered.', at: now - 5 * HOUR }; activity.push({ type: 'More time requested', text: 'Waiting for new tubes to be delivered.', at: now - 5 * HOUR }); }
    }
    return r;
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
  return { users, reports, notifications, messages: [], pending: [], resets: [], next: 285 };
}


/* ---------- Checks ---------- */
const fail = (message, more) => { throw Object.assign(new Error(message), { plain: true, ...more }); };
function words(v, max, message, optional) {
  v = typeof v === 'string' ? v.trim() : '';
  if ((!v && !optional) || v.length > max) fail(v ? `Use at most ${max} characters.` : message);
  return v;
}
const oneOf = (v, list, message) => list.includes(v) ? v : fail(message);
function emailOk(v, role) {
  v = words(v, 120, 'Enter an email address.').toLowerCase();
  if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(v)) fail('Enter a full email address.');
  if (EMAIL_RULES[role] && !EMAIL_RULES[role][0].test(v)) fail(EMAIL_RULES[role][1]);
  return v;
}
const passwordOk = v => typeof v === 'string' && v.length >= 8 && v.length <= 200 ? v : fail('Use at least 8 characters for the password.');
function photoOk(p) {
  if (!p) return null;
  if (typeof p.data !== 'string' || !/^(data:image\/jpeg;base64,[A-Za-z0-9+/=]+|\/api\/photo\/[\w-]+)$/.test(p.data)) fail('That photo could not be read. Take it again.');
  return { name: words(p.name, 200, '', true).slice(0, 80) || 'photo.jpg', size: words(p.size, 20, '', true), data: p.data };
}

/* ---------- Pieces the actions share ---------- */
function toolkit(db, me, env) {
  const user = id => db.users.find(u => u.id === id), report = id => db.reports.find(r => r.id === id) || fail('That report no longer exists.');
  const pending = id => db.pending.find(p => p.id === id);
  const now = Date.now();
  const notify = (to, title, text, about = null, href) => { if (to) db.notifications.push({ id: env.id(), to, title, text, report: about, at: now, read: false, ...(href && { href }) }); };
  const tellAdmins = (title, text, about, href) => db.users.filter(u => u.role === 'admin' && !u.off && u.id !== me?.id).forEach(u => notify(u.id, title, text, about, href));
  const log = (r, type, text, more) => r.activity.push({ type, text, at: now, ...more });
  const taken = (email, except) => [...db.users, ...db.pending.filter(p => p.role !== 'reporter')].some(u => u.id !== except && u.email === email);
  const username = name => {
    const base = name.normalize('NFD').toLowerCase().match(/[a-z0-9]+/g)?.join('.') || 'user', used = new Set([...db.users, ...db.pending].map(u => u.username));
    let n = 1, out = base;
    while (used.has(out)) out = base + ++n;
    return out;
  };
  /* A new code for someone whose account is not confirmed yet. */
  const sendCode = p => {
    Object.assign(p, { code: env.code(), tries: 0, until: now + (p.approved ? INVITE_DAYS * DAY : CODE_MINUTES * 60e3) });
    p.mail = p.approved ? { subject: 'Your CampusFix account is approved', text: `Hello ${p.name}. You can now log in to CampusFix as ${p.role === 'admin' ? 'an administrator' : 'a technician'}. Confirm your email with the code below, within ${INVITE_DAYS} days.` }
      : { subject: 'Confirm your CampusFix email', text: `Hello ${p.name}. Enter the code below to finish creating your account. It works for ${CODE_MINUTES} minutes.` };
    p.mail.at = now;
    env.outbox.push({ to: p.email, name: p.name, code: p.code, username: p.username || p.email, valid: p.approved ? `${INVITE_DAYS} days` : `${CODE_MINUTES} minutes`, pending: p.id });
  };
  /* What a person waiting to confirm may see. The code is only included when it could not be emailed. */
  const waiting = p => ({ id: p.id, name: p.name, email: p.email, role: p.role, approved: !!p.approved, terms: !!p.terms,
    mail: p.mail ? { ...p.mail, to: p.email, username: p.username, ...(env.showCode(p.email) && { code: p.code }) } : null });
  const mayTouch = r => me.role === 'admin' || r.tech === me.id || fail('That report is not assigned to you.');
  const dayName = t => new Date(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  /* From a day such as 2026-12-28, or from how urgent the job is. */
  function dueFrom(a, r) {
    const urgency = a.urgency ? oneOf(a.urgency, Object.keys(URGENCY), 'Choose how urgent this is.') : r.urgency || suggestUrgency(r);
    if (!a.day) return { urgency, due: dueIn(URGENCY[urgency][1], now) };
    const due = /^\d{4}-\d\d-\d\d$/.test(a.day) ? Date.parse(`${a.day}T${EVENING}:00:00Z`) : NaN;
    if (!due) fail('Choose a date.');
    if (due <= now) fail(`That deadline has already passed. Jobs fall due at 6 pm.`);
    if (due > now + MAX_AHEAD * DAY) fail(`Choose a date within ${MAX_AHEAD} days.`);
    return { urgency, due };
  }
  const setDue = (r, when) => { Object.assign(r, when); delete r.ask; delete r.told; if (r.due - now < WARN_HOURS * HOUR) r.told = 'soon'; };
  function assign(id, techId, a = {}) {
    const r = report(id), t = user(techId), previous = r.tech;
    if (!t || t.role !== 'technician' || t.off) fail('That technician’s account is no longer active. Choose someone else.');
    if (r.status === 'resolved') fail('This report is already resolved.');
    if (previous === techId) fail(`${t.name} already has this report.`);
    setDue(r, dueFrom(a, r));
    r.tech = techId;
    log(r, 'Assigned', `${t.name} notified. Due ${dayName(r.due)}`);
    notify(techId, r.urgency === 'urgent' ? 'Urgent assignment' : 'New assignment', `${id} ${r.title} was assigned to you. Finish it by 6 pm on ${dayName(r.due)}.`, id);
    if (previous) notify(previous, 'Task reassigned', `${id} ${r.title} is no longer assigned to you.`);
    notify(r.reporter, 'Technician assigned', `${id} has been assigned to a technician. Expected by ${dayName(r.due)}.`, id);
  }
  return { db, me, env, now, user, report, pending, notify, tellAdmins, log, taken, username, sendCode, waiting, mayTouch, assign, dueFrom, setDue, dayName };
}

/* ---------- Actions: who may use each one, whether it can be undone, and what it does ---------- */
const STAFF = ['admin', 'technician'], ANYONE = ['admin', 'technician', 'reporter'];
const ACTIONS = {
  /* Accounts */
  register: { run({ db, now, env, taken, notify, tellAdmins, sendCode, waiting }, a) {
    const role = oneOf(a.role, ['reporter', 'technician'], 'Choose what you are signing up as.');
    const p = { id: env.id(), role, name: words(a.name, 60, 'Enter your full name.'), email: emailOk(a.email, role), password: env.hash(passwordOk(a.password)), at: now, terms: a.agree ? now : fail('Agree to the terms first.') };
    if (role === 'technician') p.trade = oneOf(a.trade, TRADES, 'Choose your trade.');
    if (taken(p.email)) fail('An account or request already uses this email.');
    db.pending = db.pending.filter(x => x.email !== p.email); // a student who never confirmed can start again
    db.pending.push(p);
    if (role === 'reporter') sendCode(p);
    else tellAdmins('Technician request', `${p.name} (${p.trade}) is waiting for your approval.`, null, '#/app/staff');
    return { waiting: waiting(p) };
  } },
  login: { run({ db, now, env, sendCode, waiting }, a) {
    const who = words(a.email, 120, 'Enter your email or username.').toLowerCase();
    const u = [...db.users, ...db.pending].find(x => x.email === who || x.username === who);
    if (!env.verify(String(a.password || ''), u?.password)) fail('Incorrect login details.', { field: 'password' });
    if (u.off) fail('This account has been deactivated. Ask a CampusFix administrator to turn it back on.');
    if (db.users.includes(u)) return { login: u.id };
    if (u.role !== 'reporter' && !u.approved) fail('Your request is still waiting for an administrator. Try again once it is approved.');
    if (now > u.until || u.tries >= MAX_TRIES && now - u.mail?.at > RESEND_SECONDS * 1000) sendCode(u);
    return { waiting: waiting(u) };
  } },
  resend: { run({ now, pending, sendCode, waiting }, { id }) {
    const p = pending(id) || fail('This account has already been confirmed or cancelled. Try logging in.');
    if (p.role !== 'reporter' && !p.approved) fail('An administrator has not approved this account yet.');
    const wait = p.mail && p.mail.state !== 'failed' && !unreachable(p.email) ? Math.ceil((p.mail.at + RESEND_SECONDS * 1000 - now) / 1000) : 0;
    if (wait > 0) fail(`A code was just sent. Wait ${wait} ${wait === 1 ? 'second' : 'seconds'} before asking for another.`);
    sendCode(p);
    return { waiting: waiting(p) };
  } },
  /* The only place an account becomes real. */
  confirm: { run({ db, now, pending, notify, tellAdmins }, a) {
    const p = pending(a.id) || fail('This account has already been confirmed or cancelled. Try logging in.');
    if (p.role !== 'reporter' && !p.approved) fail('An administrator has not approved this account yet.');
    if (p.tries >= MAX_TRIES) fail('Too many wrong codes. Send a new one.');
    if (now > p.until) fail('This code has expired. Send a new one.');
    if (String(a.code) !== p.code) {
      const left = MAX_TRIES - ++p.tries;
      fail(left ? `That code is not right. ${left} ${left === 1 ? 'try' : 'tries'} left.` : 'Too many wrong codes. Send a new one.', { keep: true });
    }
    if (!p.terms && !a.agree) fail('Agree to the terms first.');
    const { id, name, email, username, password, role, trade } = p;
    db.pending = db.pending.filter(x => x !== p);
    db.users.push({ id, name, email, password, role, ...(username && { username }), ...(trade && { trade }), terms: p.terms || now, prefs: { shortcuts: true } });
    if (role !== 'reporter') {
      tellAdmins('Account confirmed', `${name} confirmed their email and can now log in.`, null, '#/app/staff');
      if (p.invitedBy) notify(id, 'Welcome to CampusFix', 'Change your temporary password in Profile / Settings.');
      db.notifications = db.notifications.filter(n => !(n.to === id && n.title === 'Account confirmed'));
    }
    return { login: id };
  } },
  /* Says the same thing whether or not the account exists, so it cannot be used to look people up. */
  forgot: { run({ db, now, env }, a) {
    const email = emailOk(a.email), u = db.users.find(x => x.email === email && !x.off), last = u && db.resets.find(r => r.id === u.id);
    if (!u || last && now - last.at < RESEND_SECONDS * 1000) return {};
    db.resets = db.resets.filter(r => r.id !== u.id);
    const r = { id: u.id, code: env.code(), tries: 0, at: now, until: now + CODE_MINUTES * 60e3 };
    db.resets.push(r);
    env.outbox.push({ to: u.email, name: u.name, code: r.code, username: u.username || u.email, valid: `${CODE_MINUTES} minutes`, reset: u.id });
    return {};
  } },
  reset: { run({ db, now, env, notify }, a) {
    const email = emailOk(a.email), u = db.users.find(x => x.email === email && !x.off), r = u && db.resets.find(x => x.id === u.id);
    passwordOk(a.password);
    const wrong = 'That code is not right or has expired. Check it, or ask for a new one.';
    if (!r || now > r.until || r.tries >= MAX_TRIES) fail(wrong);
    if (String(a.code) !== r.code) { r.tries++; fail(wrong, { keep: true }); }
    u.password = env.hash(a.password);
    db.resets = db.resets.filter(x => x !== r);
    notify(u.id, 'Password changed', 'Your password was reset with a code sent to your email.');
    return { signOut: u.id };
  } },
  agree: { who: ANYONE, run({ me, now }) { me.terms = now; } },
  profile: { who: ANYONE, run({ me }, a) { me.name = words(a.name, 60, 'Enter your full name.'); } },
  prefs: { who: ANYONE, run({ me }, a) { me.prefs = { ...me.prefs, shortcuts: !!a.shortcuts }; } },
  password: { who: ANYONE, run({ me, env }, a) {
    if (!env.verify(String(a.old || ''), me.password)) fail('That is not your current password.');
    me.password = env.hash(passwordOk(a.password));
    return { signOut: me.id };
  } },
  read: { who: ANYONE, run({ db, me }, a) {
    const ids = new Set(Array.isArray(a.ids) ? a.ids : []);
    db.notifications.forEach(n => { if (n.to === me.id && ids.has(n.id)) n.read = !!a.read; });
  } },
  contact: { run({ db, env, now, tellAdmins }, a) {
    const m = { id: env.id(), name: words(a.name, 60, 'Enter your name.'), email: emailOk(a.email), message: words(a.message, 500, 'Enter your message.'), at: now };
    db.messages.push(m);
    tellAdmins(`Message from ${m.name}`, `${m.message} (${m.email})`);
  } },

  /* Reports */
  report: { who: ['reporter'], run({ db, me, now, notify, tellAdmins }, a) {
    const pos = a.pos && Number.isFinite(a.pos.lat) && Number.isFinite(a.pos.lng) ? { lat: a.pos.lat, lng: a.pos.lng, ...(Number.isFinite(a.pos.acc) && { acc: a.pos.acc }) } : null;
    const location = oneOf(a.location, [...LOCATIONS, OUTDOORS], 'Choose a place on campus.');
    if (pos ? offCampus(pos) > PIN_SLACK : !PLACES[location]) fail('That spot is outside KNUST. Pin a place inside the campus.');
    const out = location === OUTDOORS && { thing: words(a.thing, 40, 'Say what needs fixing outdoors.'), near: oneOf(a.near, Object.keys(PLACES), 'Pin the spot on the map.') };
    const r = { id: 'CF-' + String(db.next++).padStart(4, '0'), title: words(a.title, 60, 'Name the issue.'), category: oneOf(a.category, CATEGORIES, 'Choose the kind of fault.'), location, spot: words(a.spot, 40, '', true),
      description: words(a.description, 500, 'Describe the fault.'), ...out, pos, photo: photoOk(a.photo), status: 'pending', reporter: me.id, tech: null, at: now, activity: [{ type: 'Pending', text: 'Report received', at: now }] };
    if (r.description.length < 20) fail('Describe the fault in at least 20 characters.');
    db.reports.push(r);
    notify(me.id, 'Report received', r.id + ' is awaiting assignment.', r.id);
    tellAdmins('New report', `${r.id} ${r.title} needs a technician.`, r.id);
    return { id: r.id };
  } },
  assign: { who: ['admin'], undo: true, run({ assign }, a) { assign(a.id, a.tech, a); } },
  assignMany: { who: ['admin'], undo: true, run({ db, assign }, a) {
    const free = (Array.isArray(a.picks) ? a.picks : []).filter(([id]) => db.reports.some(r => r.id === id && !r.tech && r.status !== 'resolved'));
    free.forEach(([id, tech, urgency]) => assign(id, tech, { urgency }));
    return { done: free.length };
  } },
  status: { who: STAFF, undo: true, run({ me, now, user, report, notify, tellAdmins, log, mayTouch, dueFrom, setDue }, a) {
    const r = report(a.id), status = oneOf(a.status, Object.keys(STATUS), 'Choose a status.'), photo = photoOk(a.photo), note = words(a.note, 300, '', true), active = r.tech && !user(r.tech).off;
    mayTouch(r);
    if (status === r.status) fail(`This report is already ${STATUS[status].toLowerCase()}.`);
    if (me.role === 'technician') {
      if (!(r.status === 'pending' && status === 'progress') && !(r.status === 'progress' && status === 'resolved')) fail('Start the work before marking this resolved.');
      if (status === 'resolved' && !photo) fail('Take a photo of the finished repair first.');
    } else if (status !== 'pending' && !active) fail('Assign a technician before moving this report forward.');
    const reopened = r.status === 'resolved';
    r.status = status;
    if (!active) { r.tech = null; delete r.due; } // reopened after its technician left
    delete r.ask;
    if (reopened && r.due && r.due < now) setDue(r, dueFrom({}, r)); // reopened, so it needs a new deadline
    log(r, STATUS[status], { pending: 'Returned to pending', progress: 'Work started', resolved: 'Repair completed' }[status], { ...(note && { note }), ...(photo && { photo }), ...(status === 'resolved' && r.due && { due: r.due }) });
    const line = status === 'resolved' ? `${r.id} has been resolved.` : `${r.id} is now ${STATUS[status].toLowerCase()}.`, title = status === 'resolved' ? 'Report resolved' : 'Report updated';
    notify(r.reporter, title, status === 'resolved' ? `${line} You earned ${POINTS} points.` : line, r.id);
    if (r.tech && r.tech !== me.id) notify(r.tech, title, line, r.id);
    tellAdmins(title, line, r.id);
  } },
  /* Move a deadline without changing the technician. */
  deadline: { who: ['admin'], undo: true, run({ report, dueFrom, setDue, dayName, log, notify }, a) {
    const r = report(a.id);
    if (!r.tech || r.status === 'resolved') fail('Only an open job with a technician can have a deadline.');
    setDue(r, dueFrom(a, r));
    log(r, 'Deadline set', `Due ${dayName(r.due)}`);
    notify(r.tech, 'Deadline changed', `${r.id} ${r.title} is now due by 6 pm on ${dayName(r.due)}.`, r.id);
    notify(r.reporter, 'New expected date', `${r.id} is now expected by ${dayName(r.due)}.`, r.id);
  } },
  /* For jobs assigned before deadlines existed: a suggested one each, counted from today. */
  deadlines: { who: ['admin'], undo: true, run({ db, dueFrom, setDue, dayName, log, notify }, a) {
    const rs = db.reports.filter(r => Array.isArray(a.ids) && a.ids.includes(r.id) && r.tech && !r.due && r.status !== 'resolved');
    rs.forEach(r => { setDue(r, dueFrom({}, r)); log(r, 'Deadline set', `Due ${dayName(r.due)}`); notify(r.tech, 'Deadline set', `${r.id} ${r.title} is due by 6 pm on ${dayName(r.due)}.`, r.id); });
    return { done: rs.length };
  } },
  askTime: { who: ['technician'], undo: true, run({ report, mayTouch, dueFrom, dayName, log, now, me, tellAdmins }, a) {
    const r = report(a.id); mayTouch(r);
    if (!r.due || r.status === 'resolved') fail('This job has no deadline to move.');
    if (r.ask) fail('You have already asked for more time. Wait for an answer.');
    if (!a.day) fail('Choose a date.');
    const { due: to } = dueFrom(a, r), reason = words(a.reason, 200, 'Say why you need more time.');
    if (to <= r.due) fail(`Choose a date after ${dayName(r.due)}.`);
    r.ask = { to, reason, at: now };
    log(r, 'More time requested', reason);
    tellAdmins('More time requested', `${me.name} asks to finish ${r.id} ${r.title} by ${dayName(to)}.`, r.id);
  } },
  answerTime: { who: ['admin'], undo: true, run({ report, setDue, dayName, log, now, notify }, a) {
    const r = report(a.id), ask = r.ask || fail('That request has already been answered.');
    const yes = a.yes === true && (ask.to > now || fail('The date they asked for has passed. Set a new deadline instead.'));
    if (yes) { setDue(r, { due: ask.to }); log(r, 'Deadline moved', `Now due ${dayName(r.due)}`); }
    else { delete r.ask; log(r, 'Deadline kept', `Still due ${dayName(r.due)}`); }
    notify(r.tech, yes ? 'More time approved' : 'More time declined', `${r.id} ${r.title} is ${yes ? 'now' : 'still'} due by 6 pm on ${dayName(r.due)}.`, r.id);
    if (yes) notify(r.reporter, 'New expected date', `${r.id} is now expected by ${dayName(r.due)}.`, r.id);
  } },
  /* Tells people about deadlines that are close or have passed, once each. Any open page asks for this when one is due. */
  nudge: { who: STAFF, run({ db, user, notify, now }) {
    const rs = db.reports.filter(r => noticeFor(r, now));
    rs.forEach(r => {
      r.told = noticeFor(r, now);
      if (r.told === 'soon') return notify(r.tech, 'Due soon', `${r.id} ${r.title} is due by 6 pm today. Ask for more time if you need it.`, r.id);
      notify(r.tech, 'Job overdue', `${r.id} ${r.title} is past its deadline. Finish it safely or ask for more time.`, r.id);
      db.users.filter(u => u.role === 'admin' && !u.off).forEach(u => notify(u.id, 'Job overdue', `${r.id} ${r.title}, with ${user(r.tech).name}, is past its deadline.`, r.id));
    });
    return { done: rs.length };
  } },
  note: { who: STAFF, undo: true, run({ report, log, mayTouch }, a) { const r = report(a.id); mayTouch(r); log(r, 'Work note', words(a.note, 300, 'Enter a work note.')); } },
  remind: { who: ['admin'], undo: true, run({ db, user, notify, log, now }, a) {
    const due = db.reports.filter(r => Array.isArray(a.ids) && a.ids.includes(r.id) && r.tech && r.status === 'pending' && !(now - r.reminded < DAY));
    due.forEach(r => {
      const d = Math.floor((now - r.at) / DAY);
      r.reminded = now; log(r, 'Reminder', user(r.tech).name + ' reminded');
      notify(r.tech, 'Please start this job', `${r.id} ${r.title} has waited ${d ? `${d} ${d === 1 ? 'day' : 'days'}` : 'less than a day'}.`, r.id);
    });
    return { done: due.length };
  } },

  press: { who: ['reporter'], undo: true, run({ db, me, now, dayName, log, notify, tellAdmins }, a) {
    const r = db.reports.find(x => x.id === a.id && x.reporter === me.id) || fail('You can only do this for your own report.');
    if (r.status === 'resolved') fail('This report is already resolved.');
    if (now < pressAt(r)) fail(`You can apply pressure from ${dayName(pressAt(r))} if nobody works on it before then.`);
    const days = Math.floor((now - attendedAt(r)) / DAY);
    r.pressed = now;
    log(r, 'Pressure', `No attention for ${days} days`);
    notify(r.tech, 'The reporter is still waiting', `${r.id} ${r.title} has had no update for ${days} days. Start it, add a note or ask for more time.`, r.id);
    tellAdmins('A reporter is still waiting', `${r.id} ${r.title} has had no attention for ${days} days${r.tech ? '' : ' and has no technician'}.`, r.id);
  } },

  /* Staff accounts. Accounts are never deleted, so old reports keep their names. */
  addStaff: { who: ['admin'], run({ db, me, now, env, taken, username, sendCode }, a) {
    const role = oneOf(a.role, STAFF, 'Choose a role.'), name = words(a.name, 60, 'Enter their full name.'), email = emailOk(a.email, role);
    if (taken(email)) fail('Another account already uses this email.');
    const p = { id: env.id(), name, email, password: env.hash(passwordOk(a.password)), role, ...(role === 'technician' && { trade: oneOf(a.trade, TRADES, 'Choose a trade.') }), at: now, username: username(name), approved: now, invitedBy: me.id };
    db.pending = db.pending.filter(x => x.email !== email);
    db.pending.push(p); sendCode(p);
    return { id: p.id };
  } },
  approve: { who: ['admin'], run({ pending, now, username, sendCode }, { id }) {
    const p = pending(id);
    if (!p || p.approved || p.role !== 'technician') fail('This request has already been dealt with.');
    p.approved = now; p.username = username(p.name); sendCode(p);
  } },
  removePending: { who: ['admin'], run({ db, pending }, { id }) {
    if (!pending(id)) fail('This request has already been dealt with.');
    db.pending = db.pending.filter(x => x.id !== id);
  } },
  editStaff: { who: ['admin'], run({ user, taken }, a) {
    const u = user(a.id);
    if (!u || u.role === 'reporter') fail('That account no longer exists.');
    const email = emailOk(a.email, String(a.email).trim().toLowerCase() === u.email ? null : u.role);
    if (taken(email, u.id)) fail('Another account already uses this email.');
    Object.assign(u, { name: words(a.name, 60, 'Enter their full name.'), email }, u.role === 'technician' && { trade: oneOf(a.trade, TRADES, 'Choose a trade.') });
  } },
  /* Deactivating a technician sends their open jobs back to be assigned again. */
  setActive: { who: ['admin'], undo: true, run({ db, me, user, now, log, notify }, a) {
    const u = user(a.id);
    if (!u || u.role === 'reporter') fail('That account no longer exists.');
    if (u.id === me.id) fail('You cannot deactivate your own account.');
    if (a.on) delete u.off; else u.off = now;
    if (!a.on) db.reports.filter(r => r.tech === u.id && r.status !== 'resolved').forEach(r => {
      r.tech = null; r.status = 'pending'; delete r.due; delete r.ask;
      log(r, 'Pending', 'Waiting for a new technician');
      notify(r.reporter, 'Report updated', `${r.id} is waiting for a new technician.`, r.id);
    });
    return a.on ? {} : { signOut: u.id };
  } },
  undo: { who: ANYONE, run({ db, me, now, env }, { token }) {
    const u = env.undos.get(token);
    if (!u || u.by !== me.id || now > u.until) fail('It is too late to undo that.');
    const moved = 'This has changed since, so it can no longer be undone.';
    for (const kind of ['reports', 'users']) for (const [old, was] of u[kind]) {
      const i = db[kind].findIndex(x => x.id === old.id);
      if (i < 0 || JSON.stringify(db[kind][i]) !== was) fail(moved);
      db[kind][i] = old;
    }
    db.notifications = db.notifications.filter(n => !u.sent.has(n.id));
    return { spent: token }; // the caller forgets it once this is saved, because saving can be tried again
  } },
};

/* env supplies what differs between the server and a browser: id, code, hash, verify, showCode, outbox and undos. */
function run(db, meId, name, args, env) {
  const action = Object.hasOwn(ACTIONS, name) ? ACTIONS[name] : fail('CampusFix does not know that request.');
  const me = db.users.find(u => u.id === meId && !u.off) || null;
  if (action.who && !me) fail('Please log in again.', { auth: true });
  if (action.who && !action.who.includes(me.role)) fail('Your account is not allowed to do that.', { denied: true });
  const before = action.undo && structuredClone({ reports: db.reports, users: db.users, notes: db.notifications.map(n => n.id) });
  const out = action.run(toolkit(db, me, env), args && typeof args === 'object' ? args : {}) || {};
  if (before) {
    const known = new Set(before.notes), token = env.id();
    const changed = kind => before[kind].map(old => [old, JSON.stringify(db[kind].find(x => x.id === old.id))]).filter(([old, is]) => JSON.stringify(old) !== is);
    for (const [k, u] of env.undos) if (Date.now() > u.until) env.undos.delete(k);
    env.undos.set(token, { by: me.id, until: Date.now() + UNDO_MINUTES * 60e3, reports: changed('reports'), users: changed('users'), sent: new Set(db.notifications.filter(n => !known.has(n.id)).map(n => n.id)) });
    out.undo = token;
  }
  return out;
}

/* What one person is allowed to see. Passwords and codes never leave the server. */
function viewFor(db, meId) {
  const me = db.users.find(u => u.id === meId && !u.off) || null, brief = u => ({ id: u.id, name: u.name, role: u.role, ...(u.trade && { trade: u.trade }) });
  const board = db.reports.map(r => ({ title: r.title, category: r.category, location: r.location, status: r.status, at: r.at, ...(r.thing && { thing: r.thing, near: r.near }), ...(me && { spot: r.spot, pos: r.pos }) }));
  const out = { board, users: [], reports: [], notifications: [], pending: [] };
  if (!me) return out;
  const safe = ({ password, ...u }) => u;
  out.reports = me.role === 'admin' ? db.reports : db.reports.filter(r => (me.role === 'technician' ? r.tech : r.reporter) === me.id);
  const met = new Set(out.reports.flatMap(r => [r.tech, r.reporter]));
  out.users = db.users.filter(u => u.id === me.id || me.role === 'admin' || met.has(u.id)).map(u => u.id === me.id || me.role === 'admin' && u.role !== 'reporter' ? safe(u) : brief(u));
  if (me.role === 'admin') { out.pending = db.pending.map(({ id, role, name, email, trade, at, approved, username }) => ({ id, role, name, email, trade, at, approved, username })); }
  out.notifications = db.notifications.filter(n => n.to === me.id).slice(-100);
  return out;
}
