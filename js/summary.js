/* Maintenance summary: what was fixed, what is under way and what is waiting over a period, ready to print or save as a PDF.
   It is meant to be shared, so reporters are never named and technicians only when the administrator asks for it. */
'use strict';

const PERIODS = {
  30: ['Last 30 days', () => [Date.now() - 30 * DAY, Date.now()]],
  7: ['Last 7 days', () => [Date.now() - 7 * DAY, Date.now()]],
  month: ['This month', () => { const d = new Date(); return [+new Date(d.getFullYear(), d.getMonth(), 1), Date.now()]; }],
  last: ['Last month', () => { const d = new Date(); return [+new Date(d.getFullYear(), d.getMonth() - 1, 1), +new Date(d.getFullYear(), d.getMonth(), 1) - 1]; }],
  90: ['Last 90 days', () => [Date.now() - 90 * DAY, Date.now()]],
  dates: ['Choose dates'],
};
const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOf = v => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
const shortDate = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const cellDate = t => shortDate(t).replace(/ /g, '\u00a0'); // kept on one line
/* Counted in calendar days, so it always agrees with the dates printed beside it. */
const daysFrom = (a, b) => Math.round((new Date(b).setHours(0, 0, 0, 0) - new Date(a).setHours(0, 0, 0, 0)) / DAY);
const lasting = n => n < 1 ? 'Same day' : plural(n, 'day');

/* How each report stood at the end of the period, worked out from its history, so last month's summary does not change later. */
const STEP = { Pending: 'pending', Assigned: 'pending', 'In progress': 'progress', Resolved: 'resolved' };
function standing(r, end) {
  const steps = r.activity.filter(a => STEP[a.type] && a.at <= end).sort((a, b) => a.at - b.at), last = steps.at(-1);
  return { r, status: last ? STEP[last.type] : 'pending', since: last?.at || r.at, note: last?.note, photo: last?.photo, due: last?.due };
}
function summarise([from, to]) {
  const known = db.reports.filter(r => r.at <= to).map(r => standing(r, to));
  const finished = known.filter(x => x.status === 'resolved' && x.since >= from).sort((a, b) => b.since - a.since);
  const oldest = (a, b) => a.r.at - b.r.at;
  return { from, to, received: known.filter(x => x.r.at >= from), finished, progress: known.filter(x => x.status === 'progress').sort(oldest), pending: known.filter(x => x.status === 'pending').sort(oldest),
    average: finished.length ? finished.reduce((n, x) => n + daysFrom(x.r.at, x.since), 0) / finished.length : 0 };
}

function recordHtml(s, o) {
  const cols = [['Fault', x => `<strong>${esc(x.r.title)}</strong><span>${x.r.id} / ${x.r.category}</span>`], ['Place', x => esc(fullLocation(x.r))], ['Reported', x => cellDate(x.r.at)]];
  const who = o.names ? [['Technician', x => esc(userById(x.r.tech)?.name || 'Not assigned')]] : [];
  const table = (title, cls, rows, more, none) => `<section class="rec-part"><h3 class="${cls}">${title} <span>(${rows.length})</span></h3>${rows.length ? `<table><thead><tr>${[...cols, ...more].map(c => `<th scope="col">${c[0]}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(x => `<tr>${[...cols, ...more].map(([t, f]) => `<td data-t="${t}"><div>${f(x)}</div></td>`).join('')}</tr>`).join('')}</tbody></table>` : `<p>${none}</p>`}</section>`;
  const cats = CATEGORIES.map(c => [c, ...['received', 'finished', 'progress', 'pending'].map(k => s[k].filter(x => x.r.category === c).length)]).filter(c => c.slice(1).some(Boolean));
  const shots = o.photos ? s.finished.filter(x => x.photo) : [];
  const dated = s.finished.filter(x => x.due), current = s.to > Date.now() - DAY; // deadlines can move, so a past period does not list them
  const lead = `${plural(s.received.length, 'new fault')} ${s.received.length === 1 ? 'was' : 'were'} reported and ${plural(s.finished.length, 'repair')} ${s.finished.length === 1 ? 'was' : 'were'} finished.` +
    (dated.length ? ` ${dated.filter(x => x.since <= x.due).length} of the ${dated.length}${dated.length === s.finished.length ? '' : ' with a deadline'} met ${dated.length === 1 ? 'its' : 'their'} deadline.` : '') +
    (s.finished.length ? ` On average, a repair was finished ${s.average < 1 ? 'within a day of being' : plural(+s.average.toFixed(1), 'day') + ' after it was'} reported.` : '');
  return `<header><p class="rec-brand">CampusFix</p><h2>Campus maintenance summary</h2><p>${fmtDate(s.from)} to ${fmtDate(s.to)}</p></header>
    <p class="rec-lead">${lead}</p>
    <dl class="rec-sum">${[['Reported', s.received.length, ''], ['Finished', s.finished.length, 'resolved'], ['In progress', s.progress.length, 'progress'], ['Waiting', s.pending.length, 'pending']].map(([t, n, c]) => `<div class="${c}"><dt>${t}</dt><dd>${n}</dd></div>`).join('')}</dl>
    <p class="rec-note">Reported and Finished count this period only. In progress and Waiting show how things stood on ${fmtDate(s.to)}, including faults reported earlier.</p>
    ${cats.length ? `<section class="rec-part"><h3>By type of fault</h3><table class="nums"><thead><tr>${['Type', 'Reported', 'Finished', 'In progress', 'Waiting'].map(t => `<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${cats.map(([c, ...n]) => `<tr><th scope="row">${c}</th>${n.map(v => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></section>` : ''}
    ${o.finished ? table('Finished repairs', 'resolved', s.finished, [['Finished', x => cellDate(x.since)], ['Time taken', x => lasting(daysFrom(x.r.at, x.since))], ...who, ...(s.finished.some(x => x.note) ? [['Work done', x => esc(x.note || '–')]] : [])], 'No repairs were finished in this period.') : ''}
    ${o.progress ? table('Repairs in progress', 'progress', s.progress, [['Work started', x => cellDate(x.since)], ...(current ? [['Deadline', x => x.r.due ? cellDate(x.r.due) + (isLate(x.r) ? '<span>Overdue</span>' : '') : '–']] : []), ...who], 'No repairs were in progress.') : ''}
    ${o.pending ? table('Waiting to start', 'pending', s.pending, [['Waiting for', x => lasting(daysFrom(x.r.at, s.to))], ...who], 'Nothing was waiting.') : ''}
    ${shots.length ? `<section class="rec-part"><h3>Photos of finished repairs</h3><div class="rec-shots">${shots.map(x => `<figure><img src="${x.photo.data}" alt="Finished repair: ${esc(x.r.title)}"><figcaption>${x.r.id} ${esc(x.r.title)}</figcaption></figure>`).join('')}</div></section>` : ''}
    <footer><div class="rec-sign"><p>Prepared by<br><strong>${esc(session.user.name)}</strong><br>Administrator, ${fmtDate(Date.now())}</p><p>Signature</p></div>
      <p>${o.names ? 'For the maintenance team. Contains technicians’ names.' : 'Names are left out to protect people’s privacy.'} CampusFix is a KNUST student project, so this is not an official university record.</p></footer>`;
}

const SUMMARY_PARTS = [['finished', 'Finished repairs', true], ['progress', 'Repairs in progress', true], ['pending', 'Waiting to start', true], ['photos', 'Photos of finished repairs', false], ['names', 'Technicians’ names', false]];
function pageSummary(q) {
  const on = ([k, , usual]) => q.has(k) ? q.get(k) === '1' : usual, pick = PERIODS[q.get('period')] ? q.get('period') : '30', today = isoDay(new Date());
  const day = k => /^\d{4}-\d\d-\d\d$/.test(q.get(k)) ? q.get(k) : '';
  return { title: 'Maintenance summary', html: head('Maintenance summary', 'Print or share what has been fixed and what is still being worked on.', '<button type="button" class="btn primary" id="print">Print or save as PDF</button>') +
    `<form class="rec-set" id="rec-set"><div class="rec-when"><div><label for="period">Period</label><select id="period">${Object.entries(PERIODS).sort((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0])).map(([k, [t]]) => `<option value="${k}" ${k === pick ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div data-dates><label for="from">From</label><input type="date" id="from" max="${today}" value="${day('from') || isoDay(new Date(Date.now() - 30 * DAY))}"></div><div data-dates><label for="to">To</label><input type="date" id="to" max="${today}" value="${day('to') || today}"></div></div>
      <fieldset><legend>Include</legend>${SUMMARY_PARTS.map(p => `<label class="check"><input type="checkbox" id="in-${p[0]}" ${on(p) ? 'checked' : ''}> ${p[1]}</label>`).join('')}</fieldset>
      <p class="hint" id="names-hint" hidden>Keep copies with names inside the maintenance team.</p><p class="error" id="rec-err" role="alert"></p></form>
    <article class="record" id="record" aria-label="Summary preview"></article>`,
  mount() {
    let fits = false;
    const draw = () => {
      const period = $('#period').value, o = Object.fromEntries(SUMMARY_PARTS.map(([k]) => [k, $('#in-' + k).checked])), from = $('#from').value, to = $('#to').value;
      $$('[data-dates]').forEach(d => { d.hidden = period !== 'dates'; });
      $('#names-hint').hidden = !o.names;
      const wrong = period !== 'dates' ? '' : !from || !to ? 'Choose both dates.' : from > to ? 'The first date must be before the last.' : to > today ? 'Choose dates up to today.' : '';
      $('#rec-err').textContent = wrong; $('#print').disabled = !!wrong; fits = !wrong;
      if (wrong) return $('#record').replaceChildren();
      const range = period === 'dates' ? [+dayOf(from), Math.min(Date.now(), +dayOf(to) + DAY - 1)] : PERIODS[period][1]();
      $('#record').innerHTML = recordHtml(summarise(range), o);
      $('#record').dataset.name = `CampusFix maintenance summary, ${shortDate(range[0])} to ${shortDate(range[1])}`;
      /* Kept in the address, so a refresh or a new report coming in does not lose the choices. */
      const url = new URLSearchParams({ period, ...(period === 'dates' && { from, to }), ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v ? 1 : 0])) });
      history.replaceState(null, '', '#/app/summary?' + url);
    };
    $('#rec-set').onchange = draw;
    $('#rec-set').onsubmit = e => e.preventDefault();
    $('#print').onclick = async () => {
      if (!fits) return;
      if (!window.print) return toast('This browser cannot print. Open CampusFix in Chrome or Safari.');
      await Promise.all($$('#record img').map(i => i.decode().catch(() => {})));
      print();
    };
    draw();
  } };
}
const ORDER = ['7', '30', '90', 'month', 'last', 'dates'];
/* The printed page, and the PDF's file name, take the summary's own title. */
let titleWas = '';
addEventListener('beforeprint', () => { const r = $('#record'); if (r?.dataset.name) { titleWas = document.title; document.title = r.dataset.name; } });
addEventListener('afterprint', () => { if (titleWas) document.title = titleWas; titleWas = ''; });
