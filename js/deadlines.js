/* Deadlines on the pages: the chips in lists, the dialogs, and telling people when a job is nearly due. The rules are in js/core.js. */
'use strict';

const dayNumber = t => Math.floor(t / DAY); // campus days, because Ghana is on GMT
const shortDay = t => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayValue = t => new Date(t).toISOString().slice(0, 10);
/* Words for a deadline. Reporters read an expectation, staff read a deadline. */
function dueWords(r, mine = session.user?.role === 'reporter') {
  if (!r.due || r.status === 'resolved') return null;
  const n = dayNumber(r.due) - dayNumber(Date.now());
  if (isLate(r)) return ['late', mine ? 'Taking longer than expected' : n ? `${plural(-n, 'day')} overdue` : 'Overdue today'];
  return [n < 1 ? 'soon' : 'fine', (mine ? 'Expected ' : 'Due ') + (n < 1 ? 'today' : n === 1 ? 'tomorrow' : mine ? 'by ' + shortDay(r.due) : `in ${n} days`)];
}
const dueChip = r => { const w = dueWords(r); return w ? `<span class="due ${w[0]}">${icon('pending')}${w[1]}</span>` : ''; };
const byDue = (a, b) => (a.status === 'resolved') - (b.status === 'resolved') || (a.due || Infinity) - (b.due || Infinity) || b.at - a.at;
const lateJobs = () => visibleReports().filter(r => isLate(r)).sort(byDue);
const timeAsks = () => db.reports.filter(r => r.ask).sort((a, b) => a.ask.at - b.ask.at);

/* The strip on Overview that only appears when a deadline needs somebody. */
function dueStrip() {
  const u = session.user, late = lateJobs(), asks = u.role === 'admin' ? timeAsks() : [], base = homeList(), pressed = pressedLine(base);
  if (!late.length && !asks.length && !pressed) return '';
  return `<aside class="due-strip" aria-label="Needs attention">${pressed}${late.length ? `<p>${icon('pending')}<span><strong>${plural(late.length, 'job')} overdue.</strong> ${u.role === 'admin' ? 'Check whether the technician needs help or parts.' : 'Finish safely, or ask for more time.'}</span><a class="btn" href="#/app/${base}?late=1&sort=due">See ${late.length === 1 ? 'it' : 'them'}</a></p>` : ''}
    ${asks.length ? `<p>${icon('staff')}<span><strong>${esc(userById(asks[0].tech).name)} asked for more time</strong> on ${esc(asks[0].title)}${asks.length > 1 ? `, and ${asks.length - 1} more` : ''}.</span><a class="btn" href="#/app/${base}/${asks[0].id}">Answer</a></p>` : ''}</aside>`;
}

/* ---------- Report page ---------- */
const dueRow = r => !r.due || r.status === 'resolved' ? '' : `<div><dt>${session.user.role === 'reporter' ? 'Expected by' : 'Deadline'}</dt><dd>${shortDay(r.due)}${session.user.role === 'reporter' ? '' : ', 6 pm'} ${dueChip(r)}${session.user.role === 'reporter' ? '' : `<span class="hint">${URGENCY[r.urgency]?.[0] || 'Normal'} job</span>`}</dd></div>`;
function askPanel(r) {
  if (!r.ask || r.status === 'resolved' || session.user.role === 'reporter') return '';
  const boss = session.user.role === 'admin';
  return `<section class="ask-time" aria-labelledby="ask-time"><div><h2 id="ask-time">${boss ? `${esc(userById(r.tech).name)} asks for more time` : 'You asked for more time'}</h2><p>“${esc(r.ask.reason)}”</p><p>New deadline: <strong>${shortDay(r.ask.to)}</strong> instead of ${shortDay(r.due)}</p></div>
    ${boss ? '<div class="row"><button type="button" class="btn primary" id="time-yes">Approve</button><button type="button" class="btn" id="time-no">Decline</button></div>' : '<p class="hint">Waiting for an administrator.</p>'}</section>`;
}
/* Choosing a deadline, used when assigning and when changing one. */
function dueFields(r) {
  const guess = suggestUrgency(r), keep = r.due > Date.now();
  return cards({ id: 'urgency', label: 'Finish by', cls: 'three urgent-cards', value: keep ? 'keep' : guess, hint: `Suggested: ${URGENCY[guess][0].toLowerCase()}, going by the ${guess === 'urgent' ? 'wording of the report' : 'kind of fault'}. Jobs fall due at 6 pm.`,
    options: [...(keep ? [['keep', `Keep current<small>${shortDay(r.due)}</small>`]] : []), ...Object.entries(URGENCY).map(([k, [t, d]]) => [k, `${t}<small>${shortDay(dueIn(d))}</small>`]), ['date', 'Pick a date<small>Up to 60 days</small>']] }) +
    `<div id="due-pick" hidden>${dateField('due-day', 'Date', dayValue(Date.now() + 3 * DAY), dayValue(Date.now()))}</div>`;
}
const dateField = (id, label, value, min) => `<div class="field"><label for="${id}">${label} <span aria-hidden="true">*</span></label><input type="date" id="${id}" value="${value}" min="${min}" max="${dayValue(Date.now() + MAX_AHEAD * DAY - DAY)}" aria-required="true" aria-describedby="${id}-err"><p class="error" id="${id}-err"></p></div>`;
const mountDue = () => { const box = $('#urgency'), show = () => { $('#due-pick').hidden = box.value !== 'date'; }; box.addEventListener('change', show); show(); };
function readDue(r) {
  const v = $('#urgency').value;
  return v === 'keep' ? { day: dayValue(r.due) } : v === 'date' ? { day: $('#due-day').value } : { urgency: v };
}
const dueRules = () => $('#urgency').value === 'date' ? { 'due-day': rule.required('Choose a date.') } : {};

function mountDeadlines(r, finish) {
  const on = (sel, fn) => $(sel)?.addEventListener('click', fn);
  on('#deadline', async () => {
    let undo;
    const res = await dialog({ title: r.due ? 'Change deadline' : 'Set a deadline', confirm: 'Save deadline', body: dueFields(r), onOpen: mountDue,
      onConfirm: async send => { if (!checkForm(dueRules())) return false; const when = readDue(r); undo = await send(() => undoable('deadline', { id: r.id, ...when })); } });
    if (res === 'confirm') finish('Deadline saved. The technician and reporter have been notified.', undo);
  });
  on('#more-time', async () => {
    let undo;
    const from = Math.max(r.due, Date.now());
    const res = await dialog({ title: 'Ask for more time', confirm: 'Send request', busyLabel: 'Sending…',
      body: `<p>An administrator will approve or decline. The deadline stays the same until then.</p>${dateField('due-day', 'New deadline', dayValue(from + 2 * DAY), dayValue(from + DAY))}${field({ id: 'why', label: 'Reason', type: 'textarea', required: true, max: 200, rows: 3, hint: 'For example: waiting for parts. The reporter can read this.' })}`,
      onConfirm: async send => { if (!checkForm({ 'due-day': rule.required('Choose a date.'), why: rule.required('Say why you need more time.') })) return false; const day = $('#due-day').value, reason = $('#why').value.trim(); undo = await send(() => undoable('askTime', { id: r.id, day, reason })); } });
    if (res === 'confirm') finish('Request sent to the administrator.', undo);
  });
  for (const [sel, yes] of [['#time-yes', true], ['#time-no', false]]) on(sel, async e => {
    try { const undo = await busy(e.target, 'Saving…', () => request(() => undoable('answerTime', { id: r.id, yes }))); finish(yes ? 'More time approved. The technician and reporter have been notified.' : 'Request declined. The technician has been notified.', undo); }
    catch (x) { toast(failText(x)); }
  });
}

/* ---------- Telling people in time ---------- */
let nudging = false, nudgedAt = 0;
async function nudge() {
  const u = session.user;
  if (nudging || !u || u.role === 'reporter' || net.lost || Date.now() - nudgedAt < 20e3 || !visibleReports().some(r => noticeFor(r))) return;
  nudging = true; nudgedAt = Date.now();
  const known = noteIds();
  try { await act('nudge', {}); refreshed(known); } catch { /* tried again in a minute */ }
  nudging = false;
}
setInterval(nudge, 30e3);
