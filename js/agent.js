/* The administrator's assistant: a briefing at login, suggestions the administrator can act on,
   and answers to typed questions. It works from fixed rules over the report data. Nothing is
   sent to an outside service, and nothing changes until the administrator approves it. */
'use strict';

const AGENT = 'Boa'; // Twi for "help"
const SLOW_DAYS = 7;

const days = r => Math.floor((Date.now() - r.at) / DAY);
const age = r => days(r) ? plural(days(r), 'day') : 'less than a day';
const isAre = n => n === 1 ? 'is' : 'are', hasHave = n => n === 1 ? 'has' : 'have';
const givenAt = r => r.activity.findLast(a => a.type === 'Assigned')?.at || r.at;
const isOpen = r => r.status !== 'resolved';
const oldestFirst = rs => [...rs].sort((a, b) => a.at - b.at);
const loadOf = id => db.reports.filter(r => r.tech === id && isOpen(r)).length;
const andList = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);
const reportLink = r => `<a href="#/app/reports/${r.id}">${esc(r.title)}</a>`;

/* What changed since this administrator last logged in. */
function sinceLast(id) {
  if (sessionStorage.getItem('campusfix.since') === null) {
    talk.length = 0;
    sessionStorage.setItem('campusfix.since', localStorage.getItem('campusfix.since.' + id) || '');
    try { localStorage.setItem('campusfix.since.' + id, Date.now()); } catch {}
  }
  const t = +sessionStorage.getItem('campusfix.since');
  if (!t) return '';
  const fresh = db.reports.filter(r => r.at > t).length, done = db.reports.filter(r => !isOpen(r) && r.activity.some(a => a.type === 'Resolved' && a.at > t)).length;
  return fresh || done ? `Since your last login, ${andList([fresh && `${plural(fresh, 'new report')} came in`, done && `${plural(done, 'fault')} ${done === 1 ? 'was' : 'were'} fixed`].filter(Boolean))}.` : 'Nothing new since your last login.';
}

function facts() {
  const all = db.reports, open = all.filter(isOpen), free = oldestFirst(open.filter(r => !r.tech));
  const idle = oldestFirst(open.filter(r => r.tech && r.status === 'pending'));
  return { all, open, free, idle, working: open.filter(r => r.status === 'progress'), fixed: all.filter(r => !isOpen(r)), given: open.filter(r => r.tech),
    slow: idle.filter(r => Date.now() - givenAt(r) >= SLOW_DAYS * DAY && !(Date.now() - r.reminded < DAY)),
    late: open.filter(r => isLate(r)).sort(byDue), asks: timeAsks(), undated: open.filter(r => r.tech && !r.due),
    danger: oldestFirst(open.filter(r => DANGER.test(r.title + ' ' + r.description))) };
}

/* Match by trade first, then keep the workload even. */
function makePlan(reports) {
  const team = technicians().map(t => ({ t, load: loadOf(t.id) }));
  const suits = (t, r) => t.trade === r.category || (t.trade === 'General' && !technicians().some(x => x.trade === r.category));
  const cost = (x, r) => x.load + (suits(x.t, r) ? 0 : x.t.trade === 'General' ? 2 : 4);
  return reports.map(r => {
    const best = team.reduce((a, b) => cost(b, r) < cost(a, r) ? b : a), usual = team.find(x => suits(x.t, r));
    const why = suits(best.t, r) ? `${best.t.trade === 'General' ? 'Handles general repairs' : best.t.trade + ' is their trade'}, ${plural(best.load, 'open job')} so far`
      : `${first(usual?.t || best.t)} would already have ${plural(usual?.load ?? best.load, 'open job')}, so this evens things out`;
    best.load++;
    return { r, tech: best.t.id, why };
  });
}

function suggestions(f) {
  const out = [];
  if (f.danger.length) { const r = f.danger[0]; out.push(['alert', `Check ${reportLink(r)} first`, `It mentions “${esc((r.title + ' ' + r.description).match(DANGER)[0].toLowerCase())}”, so it may be unsafe. Reported ${age(r)} ago at ${esc(placeName(r))}.`, `<a class="btn" href="#/app/reports/${r.id}">Open report</a>`]); }
  const pressed = f.open.filter(isPressed);
  if (pressed.length) { const r = pressed[0]; out.push(['alert', `${plural(pressed.length, 'report')} under pressure`, `${reportLink(r)} has had no attention for ${Math.floor((Date.now() - attendedAt(r)) / DAY)} days${r.tech ? `. It is with ${esc(first(userById(r.tech)))}` : ' and has no technician'}.${pressed.length > 1 ? ` ${plural(pressed.length - 1, 'more report')} like this.` : ''}`, `<a class="btn go" href="#/app/reports/${r.id}">Open report</a>`]); }
  if (f.asks.length) { const r = f.asks[0]; out.push(['clock', `${esc(first(userById(r.tech)))} asked for more time`, `${reportLink(r)}: “${esc(r.ask.reason)}” They want until ${shortDay(r.ask.to)}.${f.asks.length > 1 ? ` ${plural(f.asks.length - 1, 'more request')} waiting.` : ''}`, `<a class="btn go" href="#/app/reports/${r.id}">Answer</a>`]); }
  if (f.late.length) out.push(['clock', `${plural(f.late.length, 'job')} ${f.late.length === 1 ? 'is' : 'are'} overdue`, `${esc(andList([...new Set(f.late.map(r => first(userById(r.tech))))]))} may need help, parts or a new date.`, '<a class="btn" href="#/app/reports?late=1&sort=due">See them</a>']);
  if (f.undated.length) out.push(['plan', `${plural(f.undated.length, 'assigned job')} ${f.undated.length === 1 ? 'has' : 'have'} no deadline`, 'I can set one for each by how urgent it looks, counted from today.', '<button type="button" class="btn" data-agent="deadlines">Set deadlines</button>']);
  const asks = requests();
  if (asks.length) out.push(['plan', `${plural(asks.length, 'technician')} ${asks.length === 1 ? 'wants' : 'want'} to join`, `Check the name and email for ${esc(andList(asks.map(first)))}, then approve or decline.`, '<a class="btn go" href="#/app/staff">Review</a>']);
  if (f.free.length && !technicians().length) out.push(['plan', 'There are no active technicians', `${plural(f.free.length, 'report')} cannot be assigned until you add one.`, '<a class="btn go" href="#/app/staff">Add a technician</a>']);
  else if (f.free.length) out.push(['plan', `${plural(f.free.length, 'report')} ${f.free.length === 1 ? 'needs' : 'need'} a technician`, `The oldest has waited ${age(f.free[0])}. I matched each one by trade and workload.`, '<button type="button" class="btn go" data-agent="plan">Review my plan</button>']);
  if (f.slow.length) out.push(['clock', `${plural(f.slow.length, 'assigned job')} ${f.slow.length === 1 ? 'has' : 'have'} not been started`, `Given to ${esc(andList([...new Set(f.slow.map(r => first(userById(r.tech))))]))} at least a week ago.`, '<button type="button" class="btn" data-agent="remind">Send reminders</button>']);
  const groups = Object.values(Object.groupBy ? Object.groupBy(f.open.filter(r => PLACES[r.location]), r => r.location + '|' + r.category) : f.open.filter(r => PLACES[r.location]).reduce((g, r) => ((g[r.location + '|' + r.category] ??= []).push(r), g), {})).filter(g => g.length > 1 && ['Plumbing', 'Electrical'].includes(g[0].category)).sort((a, b) => b.length - a.length)[0];
  if (groups) out.push(['link', `Possible shared cause at ${esc(groups[0].location)}`, `${plural(groups.length, groups[0].category.toLowerCase() + ' fault')} open there: ${andList(groups.map(reportLink))}. One visit might settle ${groups.length === 2 ? 'both' : 'all of them'}.`, `<a class="btn" href="#/app/reports?location=${encodeURIComponent(groups[0].location)}&category=${groups[0].category}">See them</a>`]);
  return out;
}

const AGENT_ICONS = {
  alert: '<path d="M12 4l9 16H3zM12 10v4M12 17v.5"/>', plan: '<path d="M4 7l2 2 3-4M4 16l2 2 3-4M13 7h7M13 16h7"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>', link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1"/>',
};
const face = '<svg class="boa" viewBox="0 0 48 48" aria-hidden="true"><path class="ant" d="M24 11V5"/><circle class="bulb" cx="24" cy="5" r="3"/><rect x="6" y="11" width="36" height="29" rx="10"/><g class="eyes"><circle cx="17" cy="24" r="3.200"/><circle cx="31" cy="24" r="3.200"/></g><path class="smile" d="M17 31q7 5 14 0"/></svg>';
const CHIPS = ['Who has the lightest workload?', 'What is overdue?', 'What has waited longest?', 'Which building has the most faults?', 'How fast are we fixing faults?'];
const talk = []; // [question, answer] pairs, kept while logged in

/* ---------- The panel ---------- */
function briefing() {
  const u = session.user, f = facts(), news = sinceLast(u.id);
  if (sessionStorage.getItem('campusfix.brief') !== 'on') // starts as one line at each login
    return `<section class="agent shut" aria-label="${AGENT}, your assistant">${face}<p><strong>${AGENT}:</strong> ${f.free.length ? `${plural(f.free.length, 'report')} ${f.free.length === 1 ? 'needs' : 'need'} a technician.` : 'Every open report has a technician.'}${requests().length ? ` ${plural(requests().length, 'technician')} ${requests().length === 1 ? 'wants' : 'want'} to join.` : ''}</p><button type="button" class="btn" data-agent="show">Show briefing</button></section>`;
  const to = (href, n, text) => `<a href="#/app/reports?${href}">${n} ${text}</a>`;
  const tips = suggestions(f), team = technicians().map(t => [t, loadOf(t.id)]).sort((a, b) => b[1] - a[1]), most = Math.max(1, ...team.map(x => x[1]));
  return `<section class="agent" aria-labelledby="agent-title">
    <div class="agent-head">${face}<div><h2 id="agent-title" tabindex="-1">Your briefing</h2><p>I’m ${AGENT}, your assistant. ${news}</p></div>
      <div class="agent-acts">${'speechSynthesis' in window ? '<button type="button" data-agent="speak" aria-pressed="false">Read aloud</button>' : ''}<button type="button" data-agent="hide">Hide</button></div></div>
    <p class="agent-sum" id="agent-sum">There are <a href="#/app/reports">${plural(f.all.length, 'report')}</a> and ${f.open.length} ${isAre(f.open.length)} still open: ${to('status=pending&assigned=no', f.free.length, 'unassigned')}, ${to('status=pending&assigned=yes', f.idle.length, 'assigned but not started')} and ${to('status=progress', f.working.length, 'being fixed')}. ${to('status=resolved', f.fixed.length, `${hasHave(f.fixed.length)} been fixed`)}.</p>
    <div class="agent-cols"><div><h3>${tips.length ? 'What I would do first' : 'Nothing needs you right now'}</h3>
      ${tips.length ? `<ul class="tips">${tips.map(([k, t, d, a]) => `<li class="tip-${k}"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${AGENT_ICONS[k]}</svg><div><strong>${t}</strong><p>${d}</p></div>${a}</li>`).join('')}</ul>` : '<p>Every open report has a technician and work is moving.</p>'}</div>
      <div><h3>Open jobs per technician</h3><ul class="loads">${team.map(([t, n]) => `<li><a href="#/app/assignments?tech=${t.id}"><span>${esc(t.name)}<small>${t.trade}</small></span><b>${n}</b><i style="--w:${n / most}"></i></a></li>`).join('')}</ul>
      <form id="ask-form" novalidate><h3><label for="ask">Ask ${AGENT}, or tell it what to do</label></h3>
        <div class="ask"><input id="ask" autocomplete="off" maxlength="120" placeholder="e.g. Unity Hall, or set deadlines"><button class="btn go">Ask</button></div></form>
      <div class="chips">${CHIPS.map(c => `<button type="button" data-ask="${c}">${c}</button>`).join('')}</div>
      <div class="talk" id="talk" role="log" aria-live="polite">${talk.map(said).join('')}</div></div></div></section>`;
}
const said = ([q, a]) => `<div><p class="q">${esc(q)}</p><div class="a">${a}</div></div>`;

/* ---------- Answers ---------- */
const COMMON = new Set('building hall halls campus gate block hostel centre center university knust main house office offices student students annex school market report reports fault faults which where there about'.split(' '));
function findPlace(q) {
  const whole = Object.keys(PLACES).filter(p => q.includes(p.toLowerCase())).sort((a, b) => b.length - a.length)[0];
  if (whole) return whole;
  const words = q.match(/[a-z]{5,}/g)?.filter(w => !COMMON.has(w)) || [];
  const score = p => words.filter(w => (p.toLowerCase().match(/[a-z]+/g) || []).includes(w)).length * 100 + (words.length ? db.reports.filter(r => r.location === p).length : 0);
  const best = Object.keys(PLACES).reduce((a, b) => score(b) > score(a) ? b : a);
  return score(best) >= 100 ? best : null;
}
/* Requests to do something. Boa says what it would do and gives a button, so the administrator still decides. */
function instruction(q, f, one) {
  const button = (act, label) => `<button type="button" class="btn go" data-agent="${act}">${label}</button>`;
  const asked = /^(how|what|who|which|when|where|why|is|are|did|does|do|has|have)\b/.test(q);
  if (asked) return '';
  const dates = /\b(deadlines?|due dates?)\b/.test(q) && /\b(set|give|add|create|put|make|choose|pick|suggest|apply|assign|change|move|extend|update)\b/.test(q);
  const give = /\b(assign|allocate)\b/.test(q), nudgeThem = /\b(remind|reminders?|nudge|chase)\b/.test(q);
  if (!dates && !give && !nudgeThem) return '';
  if (one) return one.status === 'resolved' ? `${reportLink(one)} is already fixed.` : `Open ${reportLink(one)} to ${dates && one.tech ? 'set its deadline' : one.tech ? 'change its technician or deadline' : 'assign it and choose a deadline'}.`;
  if (dates) {
    const later = f.free.length ? ` ${plural(f.free.length, 'report')} ${hasHave(f.free.length)} no technician yet, so ${f.free.length === 1 ? 'its deadline is' : 'their deadlines are'} set when you assign ${f.free.length === 1 ? 'it' : 'them'}.` : '';
    if (!f.undated.length) return `Every assigned job already has a deadline. To change one, open its report and press <strong>Change deadline</strong>.${later}${f.free.length && technicians().length ? button('plan', 'Review my plan') : ''}`;
    const groups = Object.entries(URGENCY).map(([k, [t, n]]) => [t, n, f.undated.filter(r => suggestUrgency(r) === k)]).filter(g => g[2].length);
    return `I would set ${plural(f.undated.length, 'deadline')}, judging by the wording and the kind of fault.${button('deadlines', `Set ${plural(f.undated.length, 'deadline')}`)}<ul>${groups.map(([t, n, rs]) => `<li><strong>${t}, by ${shortDay(dueIn(n))}:</strong> ${rs.map(reportLink).join(', ')}</li>`).join('')}</ul>You can change any of them afterwards.${later}`;
  }
  if (give) return !f.free.length ? 'Every open report already has a technician.' : !technicians().length ? 'There are no active technicians to assign.' : `I have matched ${plural(f.free.length, 'report')} to technicians by trade and workload, with a deadline for each. Check the plan before anyone is told.${button('plan', 'Review my plan')}`;
  return f.slow.length ? `${plural(f.slow.length, 'job')} ${hasHave(f.slow.length)} not been started a week after being assigned: ${f.slow.map(reportLink).join(', ')}.${button('remind', 'Send reminders')}` : 'Nobody needs a reminder. I only remind technicians about jobs not started within a week, and at most once a day.';
}
function answer(text) {
  const q = text.toLowerCase(), f = facts(), has = re => re.test(q);
  const some = (rs, n = 3) => rs.slice(0, n).map(r => reportLink(r)).join(', ') + (rs.length > n ? ` and ${rs.length - n} more` : '');
  const where = r => `${reportLink(r)} at ${esc(placeName(r))}`;
  const num = q.match(/\b(?:cf-?)?0?(\d{3,4})\b/), byId = num && db.reports.find(r => +r.id.slice(3) === +num[1]);
  const told = instruction(q, f, byId);
  if (told) return told;
  if (byId) return `${where(byId)} is ${STATUS[byId.status].toLowerCase()}. ${byId.tech ? `${esc(userById(byId.tech).name)} has it.` : 'Nobody is assigned yet.'} It was reported ${age(byId)} ago.`;
  const full = Object.keys(PLACES).some(p => q.includes(p.toLowerCase()));
  const tech = !full && technicians().find(t => q.match(/[\p{L}\p{N}'’-]+/gu)?.includes(first(t).toLowerCase()));
  if (tech) { const rs = oldestFirst(f.given.filter(r => r.tech === tech.id)), go = rs.filter(r => r.status === 'progress').length;
    return rs.length ? `${esc(tech.name)} (${tech.trade}) has ${plural(rs.length, 'open job')}: ${go} in progress and ${rs.length - go} not started. The oldest is ${where(rs[0])}.` : `${esc(tech.name)} (${tech.trade}) has no open jobs.`; }
  if (has(/unassigned|not assigned|no technician|without a technician|nobody/)) return f.free.length ? `${plural(f.free.length, 'report')} ${hasHave(f.free.length)} no technician: ${some(f.free, 5)}.` : 'Every open report has a technician.';
  if (has(/assigned the most|most (jobs|tasks|work)|lightest|workload|least|who is free|who's free|available|busiest|busy/)) { if (!technicians().length) return 'There are no active technicians.'; const t = technicians().map(x => [x, loadOf(x.id)]).sort((a, b) => a[1] - b[1]);
    return `${esc(t[0][0].name)} (${t[0][0].trade}) has the lightest load with ${plural(t[0][1], 'open job')}. ${esc(t.at(-1)[0].name)} has the most with ${t.at(-1)[1]}.`; }
  if (has(/overdue|\blate\b|deadline|\bdue\b/)) { const next = f.open.filter(r => r.due && !isLate(r)).sort(byDue); return `${f.late.length ? `${plural(f.late.length, 'job')} ${isAre(f.late.length)} overdue: ${some(f.late, 4)}.` : 'Nothing is overdue.'}${f.undated.length ? ` ${plural(f.undated.length, 'assigned job')} ${hasHave(f.undated.length)} no deadline yet. Say “set deadlines” and I will suggest some.` : ''}${next[0] ? ` Next is ${where(next[0])}, ${dueWords(next[0], false)[1].toLowerCase()}.` : ''}`; }
  if (has(/longest|oldest|waiting|waited/)) { const w = oldestFirst([...f.free, ...f.idle]); return w.length ? `${where(w[0])} has waited longest: ${age(w[0])} with no work started.${w[1] ? ` Next is ${where(w[1])}, at ${age(w[1])}.` : ''}` : 'Nothing is waiting. Work has started on every open report.'; }
  if (has(/urgent|danger|unsafe|safety|priority/)) return f.danger.length ? `These may be unsafe, judging by their wording: ${some(f.danger, 5)}. I only look for words such as “wires” or “burst”, so read the others too.` : 'No open report uses words that suggest danger. I only check the wording, so it is still worth reading them.';
  if (has(/how fast|how long|average|speed|fixing/)) { const t = f.fixed.map(r => (r.activity.findLast(a => a.type === 'Resolved')?.at || r.at) - r.at); if (!t.length) return 'Nothing has been fixed yet, so there is no average.';
    const hrs = t.reduce((a, b) => a + b) / t.length / HOUR; return `The ${plural(t.length, 'fixed report')} took ${hrs < 48 ? plural(Math.max(1, Math.round(hrs)), 'hour') : (hrs / 24).toFixed(1) + ' days'} on average. ${plural(f.open.filter(r => days(r) >= SLOW_DAYS).length, 'open report')} ${hasHave(f.open.filter(r => days(r) >= SLOW_DAYS).length)} been open for ${SLOW_DAYS} days or more.`; }
  if (has(/most|which building|where/)) { const c = {}; f.open.filter(r => PLACES[r.location]).forEach(r => c[r.location] = (c[r.location] || 0) + 1); const top = Math.max(0, ...Object.values(c)), at = Object.keys(c).filter(k => c[k] === top);
    return top ? `${andList(at.map(l => `<a href="#/app/reports?location=${encodeURIComponent(l)}">${esc(l)}</a>`))} ${hasHave(at.length)} the most, with ${plural(top, 'open fault')}${at.length > 1 ? ' each' : ''}.` : 'No building has an open fault.'; }
  const cat = CATEGORIES.find(c => q.includes(c.toLowerCase()));
  if (cat) { const rs = oldestFirst(f.open.filter(r => r.category === cat)); return rs.length ? `${plural(rs.length, 'open ' + cat.toLowerCase() + ' fault')}: ${some(rs, 4)}.` : `No open ${cat.toLowerCase()} faults.`; }
  const place = findPlace(q);
  if (place) { const rs = db.reports.filter(r => r.location === place), o = rs.filter(isOpen); return rs.length ? `${esc(place)} has ${plural(rs.length, 'report')}, ${o.length} still open${o.length ? `: ${some(oldestFirst(o), 4)}` : ''}.` : `Nothing has been reported at ${esc(place)}.`; }
  if (has(/today|this week|recent|new/)) { const n = has(/today/) ? 1 : 7, rs = f.all.filter(r => Date.now() - r.at < n * DAY); return `${plural(rs.length, 'report')} came in during the last ${n === 1 ? '24 hours' : '7 days'}${rs.length ? `: ${some(newest(rs), 4)}` : ''}.`; }
  if (has(/assigned/)) return `${f.given.length} of ${plural(f.open.length, 'open report')} ${hasHave(f.given.length)} a technician. ${f.idle.length} of those ${hasHave(f.idle.length)} not been started.`;
  if (has(/how many|summary|total|open|pending|progress|fixed|resolved/)) return `${plural(f.all.length, 'report')} in all: ${f.free.length} unassigned, ${f.idle.length} assigned but not started, ${f.working.length} being fixed and ${f.fixed.length} fixed.`;
  const words = q.match(/[a-z]{4,}/g)?.filter(w => !COMMON.has(w)) || [], hit = words.length ? db.reports.filter(r => words.some(w => (r.title + ' ' + placeName(r) + ' ' + r.description).toLowerCase().includes(w))) : [];
  if (hit.length) return `${plural(hit.length, 'report')} ${hit.length === 1 ? 'mentions' : 'mention'} that: ${some(newest(hit), 4)}.`;
  return 'I can’t answer that. I know about reports, buildings, technicians, workloads and deadlines. Try a building or a technician’s name, or tell me to “set deadlines”, “assign reports” or “send reminders”.';
}
function ask(text) {
  text = text.trim();
  if (!text) return $('#ask').focus();
  loadDb();
  talk.push([text, answer(text)]);
  if (talk.length > 6) talk.shift();
  const box = $('#talk');
  box.insertAdjacentHTML('beforeend', said(talk.at(-1)));
  while (box.children.length > 6) box.firstChild.remove();
  box.scrollTop = box.lastElementChild.offsetTop - box.firstElementChild.offsetTop; // start of the new answer, which can be long
  $('#ask').value = '';
}

/* ---------- Actions ---------- */
const afterAgent = (message, undo) => { render(true); $('#agent-title')?.focus({ preventScroll: true }); toast(message, revert(undo)); };

async function reviewPlan() {
  loadDb();
  const plan = technicians().length ? makePlan(facts().free) : [];
  if (!plan.length) { render(true); return toast('Every open report already has a technician.'); }
  let undo, done;
  const res = await dialog({ title: 'Assign technicians', confirm: 'Approve plan', busyLabel: 'Assigning…',
    body: `<p>Change anything you disagree with. Nobody is notified until you approve.</p><ul class="plan">${plan.map(({ r, tech, why }) =>
      `<li><label for="plan-${r.id}">${esc(r.title)}<small>${r.category} / ${esc(placeName(r))} / waiting ${age(r)}</small></label>
        <select id="plan-${r.id}" aria-describedby="why-${r.id}">${technicians().map(t => `<option value="${t.id}" ${t.id === tech ? 'selected' : ''}>${esc(t.name)} (${t.trade})</option>`).join('')}<option value="">Leave unassigned</option></select>
        <select id="due-${r.id}" data-due aria-label="Deadline for ${esc(r.title)}">${Object.entries(URGENCY).map(([k, [t, n]]) => `<option value="${k}" ${k === suggestUrgency(r) ? 'selected' : ''}>${t}: by ${shortDay(dueIn(n))}</option>`).join('')}</select>
        <p class="hint" id="why-${r.id}">${esc(why)}</p></li>`).join('')}</ul>`,
    onOpen: d => $$('.plan select:not([data-due])', d).forEach((s, i) => s.addEventListener('change', () => { $('#why-' + plan[i].r.id, d).textContent = s.value === plan[i].tech ? plan[i].why : s.value ? 'Your choice' : 'Will stay unassigned'; })),
    onConfirm: async (send, d) => {
      const picks = $$('.plan select:not([data-due])', d).map((s, i) => [plan[i].r.id, s.value, $('#due-' + plan[i].r.id, d).value]).filter(p => p[1]);
      if (!picks.length) { $('[data-dlg-err]', d).textContent = 'Choose a technician for at least one report.'; return false; }
      undo = await send(() => undoable('assignMany', { picks })); done = undo.done;
    } });
  if (res !== 'confirm') return;
  if (done) afterAgent(`${plural(done, 'report')} assigned. The technicians have been notified.`, undo);
  else { render(true); toast('Those reports were already assigned.'); }
}
async function setDeadlines(button) {
  let undo;
  if (!facts().undated.length) return toast('Every assigned job already has a deadline.');
  try { undo = await busy(button, 'Setting…', () => request(() => undoable('deadlines', { ids: facts().undated.map(r => r.id) }))); }
  catch (e) { return toast(failText(e)); }
  afterAgent(`${plural(undo.done, 'deadline')} set. The technicians have been notified.`, undo);
}
async function remind(button) {
  let undo;
  if (!facts().slow.length) return toast('Nobody needs a reminder now.');
  try { undo = await busy(button, 'Sending…', () => request(() => undoable('remind', { ids: facts().slow.map(r => r.id) }))); }
  catch (e) { return toast(failText(e)); }
  afterAgent(`${plural(undo.done, 'reminder')} sent.`, undo);
}
function speak(button) {
  const on = button.getAttribute('aria-pressed') === 'true';
  speechSynthesis.cancel();
  const off = () => { button.setAttribute('aria-pressed', 'false'); button.textContent = 'Read aloud'; };
  if (on) return off();
  const u = new SpeechSynthesisUtterance([$('#agent-title'), $('.agent-head p'), $('#agent-sum'), ...$$('.tips strong, .tips p')].map(e => e.textContent.trim().replace(/\.?$/, '.')).join(' '));
  u.lang = 'en-GB'; u.onend = u.onerror = off;
  button.setAttribute('aria-pressed', 'true'); button.textContent = 'Stop reading';
  speechSynthesis.speak(u);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-agent], [data-ask]');
  if (!b) return;
  if (b.dataset.ask) return ask(b.dataset.ask);
  const a = b.dataset.agent;
  if (a === 'plan') reviewPlan();
  if (a === 'remind') remind(b);
  if (a === 'deadlines') setDeadlines(b);
  if (a === 'speak') speak(b);
  if (a === 'hide' || a === 'show') { sessionStorage.setItem('campusfix.brief', a === 'hide' ? 'off' : 'on'); render(true); (a === 'hide' ? $('[data-agent="show"]') : $('#agent-title')).focus({ preventScroll: true }); }
});
document.addEventListener('submit', e => { if (e.target.id === 'ask-form') { e.preventDefault(); ask($('#ask').value); } });
