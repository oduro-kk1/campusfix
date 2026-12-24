/* Staff accounts: administrators add technicians and other administrators, correct their details,
   and deactivate people who have left. Accounts are never deleted, so old reports keep their names. */
'use strict';

const TRADES = ['Electrical', 'Plumbing', 'Furniture', 'Sanitation', 'General'];
const TRADE_NOTE = { General: 'Any fault' };
const staff = () => db.users.filter(u => u.role !== 'reporter');
const openJobs = id => db.reports.filter(r => r.tech === id && r.status !== 'resolved');

/* ---------- Changes. Each checks the role again, as a real server must. ---------- */
function adminOnly() { if (session.user?.role !== 'admin') throw new Error('Only an administrator can change staff accounts.'); }
function emailTaken(email, except) { return db.users.some(u => u.id !== except && u.email === email.toLowerCase()); }
function emailFits(role, email) { const problem = rule.emailFor(role, email); if (problem) throw new Error(problem); }
function saveStaff(before) { if (!saveDb()) { db = JSON.parse(before); throw new Error('storage'); } }

function addStaff({ name, email, role, trade, password }) {
  adminOnly(); emailFits(role, email);
  if (emailTaken(email)) throw new Error('Another account already uses this email.');
  const before = JSON.stringify(db), id = 'u' + Date.now();
  db.users.push({ id, name, email: email.toLowerCase(), password, role, ...(role === 'technician' && { trade }), prefs: { email: true, shortcuts: true } });
  notify(id, 'Welcome to CampusFix', 'Change your temporary password in Profile / Settings.', null);
  saveStaff(before);
  return id;
}
function editStaff(id, { name, email, trade }) {
  adminOnly();
  if (emailTaken(email, id)) throw new Error('Another account already uses this email.');
  const before = JSON.stringify(db), u = userById(id);
  if (email.toLowerCase() !== u.email) emailFits(u.role, email);
  Object.assign(u, { name, email: email.toLowerCase() }, u.role === 'technician' && { trade });
  saveStaff(before);
}
/* Deactivating a technician sends their open jobs back to be assigned again. Returns an undo. */
function setActive(id, on) {
  adminOnly();
  if (id === session.user.id) throw new Error('You cannot deactivate your own account.');
  const before = JSON.stringify(db), known = new Set(db.notifications.map(n => n.id)), jobs = on ? [] : structuredClone(openJobs(id));
  on ? delete userById(id).off : userById(id).off = Date.now();
  jobs.forEach(({ id: job }) => {
    const r = reportById(job);
    r.tech = null; r.status = 'pending';
    r.activity.push({ type: 'Pending', text: 'Waiting for a new technician', at: Date.now() });
    notify(r.reporter, 'Report updated', `${job} is waiting for a new technician.`, job);
  });
  const sent = db.notifications.filter(n => !known.has(n.id)).map(n => n.id);
  saveStaff(before);
  return () => {
    loadDb();
    on ? userById(id).off = Date.now() : delete userById(id).off;
    jobs.forEach(old => { db.reports[db.reports.findIndex(r => r.id === old.id)] = old; });
    db.notifications = db.notifications.filter(n => !sent.includes(n.id));
    saveDb();
  };
}

/* ---------- Page ---------- */
const initials = u => (u.name.match(/[\p{L}\p{N}]+/gu) || ['?']).map(w => w[0]).filter((c, i, a) => !i || i === a.length - 1).join('').toUpperCase();
function person(u) {
  const me = u.id === session.user.id, jobs = openJobs(u.id).length, name = esc(u.name);
  const about = u.off ? `${ROLES[u.role]}${u.trade ? ' / ' + u.trade : ''} / deactivated ${fmtDate(u.off)}` : u.role === 'technician' ? `<a href="#/app/assignments?tech=${u.id}">${plural(jobs, 'open job')}</a>` : 'Can manage every report';
  return `<li class="person ${u.off ? 'off' : ''}" id="p-${u.id}"><span class="mark" aria-hidden="true">${esc(initials(u))}</span>
    <div class="who"><strong>${name}${me ? ' (you)' : ''}</strong>${u.trade && !u.off ? `<span class="trade">${icon(u.trade === 'General' ? 'Other' : u.trade)}${u.trade}</span>` : ''}<span class="mail">${esc(u.email)}</span><small>${about}</small></div>
    <div class="person-acts">${u.off ? `<button type="button" class="btn" data-staff="on" data-id="${u.id}" aria-label="Reactivate ${name}">Reactivate</button>`
      : `<button type="button" class="btn" data-staff="edit" data-id="${u.id}" aria-label="Edit ${name}">Edit</button>${me ? '' : `<button type="button" class="btn" data-staff="off" data-id="${u.id}" aria-label="Deactivate ${name}">Deactivate</button>`}`}</div></li>`;
}
function pageStaff() {
  const all = staff().sort((a, b) => a.name.localeCompare(b.name)), on = all.filter(u => !u.off), off = all.filter(u => u.off);
  const techs = on.filter(u => u.role === 'technician'), admins = on.filter(u => u.role === 'admin');
  const gaps = CATEGORIES.filter(c => c !== 'Other' && !techs.some(t => t.trade === c));
  const group = (title, list) => `<h2>${title} <span class="tally">${list.length}</span></h2><ul class="people">${list.map(person).join('')}</ul>`;
  return { title: 'Staff accounts', html: head('Staff accounts', 'Add technicians and administrators, and remove access when someone leaves.', '<button type="button" class="btn primary" id="add-staff">+ Add staff</button>') +
    (gaps.length ? `<p class="notice">No active technician specialises in ${gaps.map(g => g.toLowerCase()).join(' or ')}. ${techs.some(t => t.trade === 'General') ? 'General technicians cover these faults.' : 'Add one so these faults go to the right person.'}</p>` : '') +
    (techs.length ? group('Technicians', techs) : `<h2>Technicians</h2>${empty('No active technicians', 'Reports cannot be assigned until you add one.')}`) + group('Administrators', admins) + (off.length ? group('Deactivated', off) : '') +
    '<p class="hint staff-note">Students and staff who only report faults create their own accounts on the Sign up page.</p>',
  mount() {
    $('#add-staff').onclick = () => staffForm();
    $$('[data-staff]').forEach(b => b.onclick = () => { loadDb(); const u = userById(b.dataset.id); b.dataset.staff === 'edit' ? staffForm(u) : switchStaff(u, b.dataset.staff === 'on'); });
  } };
}
const backTo = id => { render(true); const p = document.getElementById('p-' + id); p?.classList.add('fresh'); $('button', p || document)?.focus({ preventScroll: true }); p?.scrollIntoView({ block: 'nearest' }); };

const emailHint = role => role === 'technician' ? 'A personal email is fine. They log in with it.' : role === 'admin' ? 'Must be a KNUST email, ending in st.knust.edu.gh or knust.edu.gh.' : 'Technicians can use a personal email. Administrators need a KNUST one.';
/* One form for adding and editing. The trade question only appears for technicians. */
async function staffForm(u) {
  const role = () => u ? u.role : $('#s-role').value;
  const rules = {
    ...(!u && { 's-role': rule.required('Choose a role.') }),
    's-name': rule.required('Enter their full name.'),
    's-email': v => (v.toLowerCase() === u?.email ? '' : rule.emailFor(role(), v)) || (emailTaken(v, u?.id) ? 'Another account already uses this email.' : ''),
    's-trade': v => role() === 'technician' && !v ? 'Choose a trade.' : '',
    ...(!u && { 's-password': rule.newPassword }),
  };
  const trade = cards({ id: 's-trade', label: 'Trade', cls: 'three', value: u?.trade, hint: 'Used to suggest the right person for each fault.', options: TRADES.map(t => [t, `${icon(t === 'General' ? 'Other' : t)}<strong>${t}</strong>${TRADE_NOTE[t] ? `<small>${TRADE_NOTE[t]}</small>` : ''}`]) });
  let id = u?.id, name;
  const res = await dialog({ title: u ? 'Edit staff account' : 'Add staff', confirm: u ? 'Save changes' : 'Create account', busyLabel: u ? 'Saving…' : 'Creating…',
    body: (u ? '' : cards({ id: 's-role', label: 'Role', options: [['technician', '<strong>Technician</strong><small>Sees and repairs the jobs assigned to them</small>'], ['admin', '<strong>Administrator</strong><small>Sees every report and manages staff</small>']] })) +
      field({ id: 's-name', label: 'Full name', value: u?.name, required: true, max: 60, auto: 'off' }) + field({ id: 's-email', label: 'Email', type: 'email', value: u?.email, required: true, auto: 'off', hint: emailHint(u?.role) }) +
      `<div id="trade-part" ${u?.role === 'technician' ? '' : 'hidden'}>${trade}</div>` +
      (u ? '' : field({ id: 's-password', label: 'Temporary password', type: 'password', required: true, auto: 'new-password', hint: 'At least 8 characters. Give it to them yourself: this demonstration does not send email.' }) + '<label class="check"><input type="checkbox" data-show="s-password"> Show password</label>'),
    onOpen: d => {
      liveRules(rules); showPasswords(d);
      if (!u) $('#s-role').addEventListener('change', () => { $('#trade-part').hidden = role() !== 'technician'; $('#s-email-hint').textContent = emailHint(role()); const m = $('#s-email'); if (m.value) setError('s-email', rules['s-email'](m.value.trim())); });
    },
    onConfirm: async send => {
      if (!checkForm(rules)) return false;
      const v = k => $('#s-' + k).value.trim(), data = { name: v('name'), email: v('email'), role: role(), trade: $('#s-trade').value, password: u ? '' : $('#s-password').value };
      name = data.name;
      const made = await send(() => u ? editStaff(u.id, data) : addStaff(data));
      id = id || made;
    } });
  if (res !== 'confirm') return;
  backTo(id);
  toast(u ? `${name}’s details were updated.` : `${name} can now log in.`);
}
async function switchStaff(u, on) {
  const jobs = openJobs(u.id).length;
  let undo;
  const res = await dialog({ title: `${on ? 'Reactivate' : 'Deactivate'} ${esc(u.name)}?`, confirm: on ? 'Reactivate' : 'Deactivate', safe: !on,
    body: on ? `<p>They will be able to log in again${u.role === 'technician' ? ' and be given new jobs. Their old jobs stay where they are' : ''}.</p>`
      : `<p>They will be logged out and will not be able to log in. Their past work stays on record.</p>${jobs ? `<p class="notice">Their ${plural(jobs, 'open job')} will go back to Pending and wait for a new technician.</p>` : ''}`,
    onConfirm: async send => { undo = await send(() => setActive(u.id, on)); } });
  if (res !== 'confirm') return;
  backTo(u.id);
  toast(`${u.name} was ${on ? 'reactivated' : 'deactivated'}.${!on && jobs ? ` ${plural(jobs, 'report')} now ${jobs === 1 ? 'needs' : 'need'} a technician.` : ''}`, () => { undo(); backTo(u.id); toast('Change undone.'); });
}
