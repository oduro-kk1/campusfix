/* Signed-in pages for reporters, administrators and technicians. */
'use strict';

const NAV = {
  reporter: [['overview', 'Overview'], ['report', 'Report an issue'], ['reports', 'My reports'], ['notifications', 'Notifications'], ['help', 'Help']],
  admin: [['overview', 'Overview'], ['reports', 'Reports'], ['assignments', 'Assignments'], ['analytics', 'Analytics'], ['summary', 'Summary'], ['staff', 'Staff accounts'], ['notifications', 'Notifications']],
  technician: [['overview', 'Overview'], ['tasks', 'My tasks'], ['notifications', 'Notifications'], ['help', 'Help']],
};
const homeList = () => session.user.role === 'technician' ? 'tasks' : 'reports';

function appLayout(path, content) {
  const u = session.user, n = unreadCount();
  const item = ([p, t]) => `<a href="#/app/${p}" ${p === path ? 'aria-current="page"' : ''}>${icon(t === 'Home' ? 'home' : p)}<span>${t}</span>${p === 'notifications' && n ? `<span class="num" aria-label="${n} unread">${n}</span>` : ''}${p === 'staff' && requests().length ? `<span class="num" aria-label="${plural(requests().length, 'request')} waiting">${requests().length}</span>` : ''}</a>`;
  const nav = NAV[u.role].map(item).join('');
  const low = `<a href="#/app/settings" ${path === 'settings' ? 'aria-current="page"' : ''}>${icon('settings')}<span>Profile / Settings</span></a><button type="button" data-action="logout">${icon('logout')}<span>Log out</span></button>`;
  return `<div class="shell"><aside class="side"><a class="brand" href="#/app/overview">${LOGO}CampusFix</a><p>${ROLES[u.role]} workspace</p>
      <nav aria-label="Main">${nav}</nav><nav class="low" aria-label="Account">${low}</nav></aside>
    <div class="body"><header class="top"><a class="brand compact" href="#/app/overview">${LOGO}CampusFix</a><span class="wide-only">Campus maintenance</span>
      <div class="top-acts wide-only"><div class="anchor"><button type="button" data-pop="pop-notes" aria-expanded="false">Notifications (${n})</button><div class="pop notes" id="pop-notes" hidden>${notesPop()}</div></div><span aria-hidden="true">|</span>
      <div class="anchor"><button type="button" data-pop="pop-acct" aria-expanded="false">Account ${chevron}</button><div class="pop acct" id="pop-acct" hidden><p>${esc(u.name)}</p><a href="#/app/settings">Profile and settings</a><a href="#/app/help">Help</a><button type="button" data-action="logout" data-close>${icon('logout')}<span>Log out</span></button></div></div></div>
      <button type="button" class="menu-btn" data-action="menu" aria-expanded="false" aria-controls="sheet">Menu</button></header>
      <nav id="sheet" class="sheet" aria-label="Menu" hidden><h2>Navigation</h2>${nav}${u.role === 'admin' ? item(['help', 'Help']) : ''}${low}</nav>
      <main id="main">${content}</main></div>
    <nav class="bottom" aria-label="Quick">${[['overview', 'Home'], [homeList(), u.role === 'technician' ? 'Tasks' : 'Reports'], ['notifications', 'Alerts']].map(item).join('')}</nav></div>`;
}
function notesPop() {
  const list = myNotifications().slice(0, 4), any = unreadCount();
  return `<div class="between"><h2>Notifications</h2>${any ? '<button type="button" class="link" data-action="read-all" data-close>Mark all read</button>' : ''}</div>
    ${list.length ? list.map(n => `<a class="note ${n.read ? '' : 'unread'}" data-note="${n.id}" href="${noteHref(n)}"><strong>${esc(n.title)}</strong><span>${esc(n.text)}</span></a>`).join('') : '<p class="sub">Nothing yet. Updates to your reports appear here.</p>'}
    <a class="more" href="#/app/notifications">View all notifications ${arrow}</a>`;
}
const arrow = '<span aria-hidden="true">&gt;</span>';
const noteHref = n => n.href || (n.report ? `#/app/${homeList()}/${n.report}` : '#/app/notifications');

/* ---------- Shared pieces ---------- */
function table(rows, base, showTech) {
  return `<ul class="list">${rows.map(r => `<li><a class="item" data-loc="${esc(r.location)}" href="#/app/${base}/${r.id}"><span class="mark ${r.status}">${icon(r.category)}</span>
    <span class="what"><strong>${esc(r.title)}</strong><span>${r.id} / ${esc(placeName(r))}${showTech ? ` / ${r.tech ? esc(userById(r.tech).name) : 'Not assigned'}` : ''}</span></span><span class="end">${badge(r)}${dueChip(r) || ago(r.at)}</span></a></li>`).join('')}</ul>`;
}
/* What the map card says about one building. */
const placeCard = (rs, base) => loc => {
  const here = rs.filter(r => r.location === loc), open = here.filter(r => r.status !== 'resolved').length;
  return `<p>${here.length ? `${plural(here.length, base === 'tasks' ? 'task' : 'report')}, ${open} open.` : 'Nothing here for you.'}</p>${here.length ? `<p><a href="#/app/${base}?location=${encodeURIComponent(loc)}"><strong>See ${here.length === 1 ? 'it' : 'them'} in the list ${arrow}</strong></a></p>` : ''}`;
};
/* List beside the map; choosing a building filters the list. */
const withMap = (list, caption) => `<div class="with-map"><div>${list}</div>${mapSlot(caption)}</div>`;
const TONE = { Pending: 'pending', Assigned: 'pending', 'In progress': 'progress', Resolved: 'resolved', Completed: 'resolved' };
const tiles = list => `<div class="tiles" style="--n:${list.length}">${list.map(([t, n, href]) =>
  href ? `<a class="tile ${TONE[t] || ''}" href="${href}"><span>${t}</span><strong>${n}</strong></a>` : `<div class="tile ${TONE[t] || ''}"><span>${t}</span><strong>${n}</strong></div>`).join('')}</div>`;
const count = (rs, s) => rs.filter(r => r.status === s).length;
const newest = rs => [...rs].sort((a, b) => b.at - a.at);
const newButton = '<a class="btn primary" href="#/app/report">+ Report an issue</a>';
const empty = (title, text, action = '') => `<div class="empty"><div><h2>${title}</h2><p>${text}</p></div>${action}</div>`;

/* ---------- Overview ---------- */
/* The time comes from the person's own device. Someone who has just joined is welcomed, not welcomed back. */
const first = u => u.name.split(' ')[0];
const greeting = (u, h = new Date().getHours()) => `Good ${h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : 'evening'}, ${esc(first(u))}`;
const welcome = () => sessionStorage.getItem('campusfix.new') ? 'Welcome to CampusFix.' : 'Welcome back.';

function pageOverview() {
  const u = session.user, rs = visibleReports(), base = homeList();
  const link = s => `#/app/${base}?status=${s}`;
  let html = head(greeting(u), welcome() + ' Here is the latest activity for your workspace.', u.role === 'reporter' ? newButton : '');
  if (u.role === 'technician') {
    const todo = rs.filter(r => r.status !== 'resolved').sort(byDue);
    html += dueStrip() + safetyNote() + tiles([['Assigned', count(rs, 'pending'), link('pending')], ['In progress', count(rs, 'progress'), link('progress')], ['Completed', count(rs, 'resolved'), link('resolved')]]) +
      withMap('<h2>Tasks requiring attention</h2>' + (todo.length ? table(todo.slice(0, 6), base) : empty('You are up to date', 'New assignments will appear here.')), 'Tap a building to see its tasks');
  } else {
    if (u.role === 'admin') html += briefing() + dueStrip();
    else html += waitingStrip();
    html += tiles([[u.role === 'admin' ? 'All reports' : 'My reports', rs.length, `#/app/${base}`], ['Pending', count(rs, 'pending'), link('pending')], ['In progress', count(rs, 'progress'), link('progress')], ['Resolved', count(rs, 'resolved'), link('resolved')]]) + (u.role === 'reporter' ? pointsCard() : '');
    html += withMap(rs.length ? `<div class="between"><h2>Recent reports</h2><a href="#/app/${base}"><strong>View all reports ${arrow}</strong></a></div>` + table(newest(rs).slice(0, 5), base)
      : empty('No reports yet', 'When you report a fault, you can follow it from here.', newButton), 'Tap a building to see its reports');
  }
  return { title: 'Overview', html, mount: () => maps.mount({ counts: tally(rs), reports: rs, card: placeCard(rs, base), key: 'overview' }) };
}

/* ---------- Report lists ---------- */
let listMap = false; // small screens: is the map open above the list?
const SORTS = { due: 'Deadline', newest: 'Newest first', oldest: 'Oldest first', status: 'Status' };
function pageList(q, kind) {
  const u = session.user, tech = kind === 'tasks', assign = kind === 'assignments';
  const title = { tasks: 'My tasks', assignments: 'Assignments', reports: u.role === 'admin' ? 'Reports' : 'My reports' }[kind];
  const all = assign ? db.reports.filter(r => r.tech) : visibleReports();
  const get = k => q.get(k) || '';
  const url = changes => { const n = new URLSearchParams(q); for (const [k, v] of Object.entries(changes)) v ? n.set(k, v) : n.delete(k); return `#/app/${kind}${n.size ? '?' + n : ''}`; };
  const base = assign ? 'assignments' : kind, usual = tech ? 'due' : 'newest', sort = SORTS[get('sort')] ? get('sort') : usual; // technicians see what is due first
  const tabs = [['', 'All'], ['pending', tech ? 'Assigned' : 'Pending'], ['progress', 'In progress'], ['resolved', tech ? 'Completed' : 'Resolved']];
  const filterFields = () => field({ id: 'f-location', label: 'Location', placeholder: 'All locations', options: [OUTDOORS, ...LOCATIONS], value: get('location') }) +
    field({ id: 'f-category', label: 'Category', placeholder: 'All categories', options: CATEGORIES, value: get('category') }) +
    (kind === 'reports' && u.role === 'admin' ? field({ id: 'f-assigned', label: 'Technician', placeholder: 'Any', options: [['no', 'Not assigned'], ['yes', 'Assigned']], value: get('assigned') }) : '') +
    (assign ? field({ id: 'f-tech', label: 'Technician', placeholder: 'All technicians', options: technicians().map(t => [t.id, t.name]), value: get('tech') }) : '');
  const results = () => {
    const s = get('q').trim().toLowerCase(), order = Object.keys(STATUS);
    let rs = all.filter(r => (!get('status') || r.status === get('status')) && (!get('location') || r.location === get('location')) &&
      (!get('category') || r.category === get('category')) && (!get('late') || isLate(r)) && (!get('waiting') || canPress(r)) && (!get('pressed') || isPressed(r)) && (!get('assigned') || (get('assigned') === 'yes') === !!r.tech) && (!get('tech') || r.tech === get('tech')) &&
      (!s || [r.id, r.title, fullLocation(r), r.category, r.description].join(' ').toLowerCase().includes(s)));
    rs = newest(rs);
    if (sort === 'due') rs.sort(byDue);
    if (sort === 'oldest') rs.reverse();
    if (sort === 'status') rs.sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status));
    const chips = [['late', get('late') && 'Overdue'], ['waiting', get('waiting') && 'No attention for two weeks'], ['pressed', get('pressed') && 'Under pressure'], ['location', get('location')], ['category', get('category')], ['assigned', get('assigned') && (get('assigned') === 'no' ? 'Not assigned' : 'Assigned')], ['tech', get('tech') && userById(get('tech'))?.name]].filter(c => c[1]);
    const noun = tech ? 'task' : 'report';
    return `<div class="result-line"><p role="status">${rs.length === all.length ? plural(rs.length, noun) : `Showing ${rs.length} of ${plural(all.length, noun)}`}</p>
      ${chips.map(([k, v]) => `<a class="chip" href="${url({ [k]: '' })}" aria-label="Remove filter ${esc(v)}">${esc(v)} <span aria-hidden="true">×</span></a>`).join('')}</div>` +
      (rs.length ? table(rs, base, u.role === 'admin') : all.length ? empty(`No matching ${noun}s`, 'Try another search or clear the filters.', `<a class="btn" href="#/app/${kind}">Clear filters</a>`)
        : empty(`No ${noun}s yet`, tech ? 'Work assigned to you will appear here.' : 'When you report a fault, you can follow it from here.', u.role === 'reporter' ? newButton : ''));
  };
  return { title, html: head(title, `Find and follow maintenance ${tech ? 'tasks' : 'reports'}.`, u.role === 'reporter' ? newButton : '') +
    `<nav class="tabs" aria-label="Status">${tabs.map(([s, t]) => `<a href="${url({ status: s })}" ${get('status') === s ? 'aria-current="true"' : ''}>${icon(s || 'all')}<span>${t}</span><span class="num">${s ? count(all, s) : all.length}</span></a>`).join('<i aria-hidden="true"></i>')}</nav>
    <div class="tools"><label class="sr" for="search">Search ${tech ? 'tasks' : 'reports'}</label><input type="search" id="search" placeholder="Search ${tech ? 'tasks' : 'reports'}..." value="${esc(get('q'))}">
      <div class="anchor"><button type="button" class="btn" data-pop="pop-filter" aria-expanded="false">Filters ${chevron}</button>
      <form class="pop filter" id="pop-filter" hidden>${filterFields()}<div class="between"><a href="${url({ location: '', category: '', assigned: '', tech: '' })}">Clear</a><button class="btn primary">Apply filters</button></div></form></div>
      <div><label class="sr" for="sort">Sort by</label><select id="sort">${Object.entries(SORTS).map(([k, v]) => `<option value="${k}" ${k === sort ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <button type="button" class="btn map-toggle" id="map-toggle" aria-expanded="${listMap}">${listMap ? 'Hide map' : 'Show map'}</button></div>
    ${withMap(`<div id="results">${results()}</div>`, 'Tap a building to filter the list')}`,
  mount() {
    const side = $('.with-map');
    side.classList.toggle('open', listMap);
    maps.mount({ counts: tally(all), reports: all, selected: get('location'), card: () => '', key: 'list' + get('location'),
      onPick: loc => { const off = get('location') === loc; keepFocus = off ? '[data-view][aria-pressed=true]' : '#map-title'; location.hash = url({ location: off ? '' : loc }); } });
    $('#map-toggle').onclick = e => {
      listMap = !listMap; side.classList.toggle('open', listMap);
      e.target.setAttribute('aria-expanded', listMap); e.target.textContent = listMap ? 'Hide map' : 'Show map';
      if (listMap) maps.refresh();
    };
    $('#search').addEventListener('input', e => {
      e.target.value ? q.set('q', e.target.value) : q.delete('q');
      history.replaceState(null, '', url({}));
      $('#results').innerHTML = results();
      $$('.tabs a').forEach((a, i) => { a.href = url({ status: tabs[i][0] }); });
    });
    $('#sort').addEventListener('change', e => { keepFocus = '#sort'; location.hash = url({ sort: e.target.value === usual ? '' : e.target.value }); });
    $('#pop-filter').addEventListener('submit', e => {
      e.preventDefault();
      const next = url(Object.fromEntries($$('select', e.target).map(s => [s.id.slice(2), s.value])));
      closePop(); keepFocus = '[data-pop="pop-filter"]';
      next === location.hash ? render() : location.hash = next;
    });
  } };
}

/* ---------- Report form ---------- */
/* Common outdoor things: the category each belongs to, and its picture. */
const THINGS = {
  'Street light': ['Electrical', '<path d="M7 21V6a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v1M4 21h6M13 7h8l-1.500 4h-5zM17 14v3M13.500 13l-1.500 2M20.500 13l1.500 2"/>'],
  'Lovers’ bench': ['Furniture', '<path d="M3 13h18M4 9h16M5 13v6M19 13v6M5 9v4M19 9v4"/><path d="M12 6.500 10.200 4.700a1.200 1.200 0 0 1 1.800-1.600 1.200 1.200 0 0 1 1.800 1.600z"/>'],
  'Road or walkway': ['Other', '<path d="M8 3 4 21M16 3l4 18M12 4v3M12 10.500v3M12 17v3"/>'],
  'Gutter or drain': ['Sanitation', '<path d="M3 8h18v9H3zM7 8v9M11 8v9M15 8v9M19 8v9"/>'],
  'Rubbish bin': ['Sanitation', '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>'],
};
const draftKey = () => 'campusfix.draft.' + session.user.id;
const readDraft = () => { try { return JSON.parse(localStorage.getItem(draftKey())); } catch { return null; } };
function pageReport(q) {
  if (!here.ok) return { title: 'Report an issue', html: head('Report an issue', `Reporting is open to people on the KNUST campus and within ${VICINITY / 1000} km of it.`) +
    `<section class="fence"><div class="fence-art" aria-hidden="true">${SVG('<path d="M12 21s7-6.500 7-12a7 7 0 0 0-14 0c0 5.500 7 12 7 12z"/><circle cx="12" cy="9" r="2.500"/>')}</div><div><h2>Confirm you are around KNUST</h2>
      <p>Your browser will ask to use your location. CampusFix checks it on this device and does not save it.</p><p class="error" id="fence-err" role="alert"></p>
      <button type="button" class="btn primary big" id="check-here">Check my location</button></div></section>`,
  mount() {
    const check = async () => {
      $('#fence-err').textContent = '';
      const why = await busy($('#check-here'), 'Checking…', checkHere);
      if (!$('#check-here')) return;
      if (!why) return render();
      $('#fence-err').innerHTML = `${esc(why)} You cannot send a report from here. <span class="hint">Showing this away from campus? Turn on the demo location in <a href="#/app/settings">Settings</a>.</span>`;
      $('#check-here').textContent = 'Check again';
    };
    $('#check-here').onclick = check;
    /* Do not make people press the button again once they have said yes. */
    if (here.demo) check(); else navigator.permissions?.query({ name: 'geolocation' }).then(p => { if (p.state === 'granted' && $('#check-here')) check(); }).catch(() => {});
  } };
  const picked = LOCATIONS.includes(q.get('loc')) && q.get('loc');
  const draft = { ...readDraft(), ...(picked && { location: picked, place: 'inside' }) }, ids = ['thing', 'thing-name', 'category', 'title', 'location', 'spot', 'description'];
  const outdoors = () => $('#place').value === 'outside', other = () => $('#thing').value === 'other';
  const rules = {
    thing: v => outdoors() && !v ? 'Choose what needs fixing.' : '', 'thing-name': v => outdoors() && other() && !v ? 'Name the thing that needs fixing.' : '',
    ping: () => outdoors() && $('#spot-line').hidden ? 'Ping your location, or tap the exact spot on the map.' : '',
    category: v => (!outdoors() || other()) && !v ? 'Select a category.' : '', title: v => !v ? 'Name the issue.' : v.length < 5 ? 'Be more specific, for example Street light is off.' : '',
    location: v => outdoors() ? '' : !v ? 'Select a location.' : !LOCATIONS.includes(v) ? 'Choose a location from the list.' : v === ELSEWHERE && $('#spot-line').hidden ? 'Pin the exact spot on the map.' : '',
    description: v => !v ? 'Describe the fault.' : v.length < 20 ? 'Be more specific. Say what is wrong and exactly where, in at least 20 characters.' : '',
  };
  return { title: 'Report an issue', html: head('Report an issue', 'Be detailed and specific, so the technician can find the fault and bring the right tools.') +
    `<p class="notice" id="restored" ${readDraft() ? '' : 'hidden'}><span>Your saved draft has been restored. Photos are not kept in drafts.</span> <button type="button" class="link" id="fresh">Start again</button></p>
    <form novalidate id="report"><div class="cols"><div>
      ${cards({ id: 'place', label: 'Where is the fault?', cls: 'two', value: draft.place || 'inside', options: [['inside', '<strong>In a building</strong><small>Rooms, halls, offices</small>'], ['outside', '<strong>Outdoors</strong><small>Street lights, benches, walkways</small>']] })}
      <div id="out-part" hidden>${cards({ id: 'thing', label: 'What needs fixing?', cls: 'three', value: draft.thing, options: Object.entries(THINGS).map(([k, [, path]]) => [k, SVG(path) + k]).concat([['other', icon('Other') + 'Something else']]) })}
        <div id="name-part" hidden>${field({ id: 'thing-name', label: 'Name it', required: true, max: 30, value: draft['thing-name'] || '', hint: 'For example, Bus stop shelter' })}</div>
        <div class="field"><span class="label">Exact spot <span aria-hidden="true">*</span></span><button type="button" class="btn ping" id="ping" aria-describedby="ping-err pinged">${SVG('<path d="M12 21s7-6.500 7-12a7 7 0 0 0-14 0c0 5.500 7 12 7 12z"/><circle cx="12" cy="9" r="2.500"/>')} Ping my location</button>
          <p class="hint" id="pinged" role="status">Stand beside it and press this, or tap the spot on the map.</p><p class="error" id="ping-err"></p></div></div>
      <div id="cat-part">${cards({ id: 'category', label: 'What kind of fault is it?', cls: 'five', value: draft.category, options: CATEGORIES.map(c => [c, icon(c) + c]) })}</div>
      ${field({ id: 'title', label: 'Name the issue', required: true, max: 60, value: draft.title || '', hint: 'For example, Leaking tap or Street light is off' })}
      <div id="in-part">${field({ id: 'location', label: 'Location', required: true, control: a => `<div class="combo"><input type="text" role="combobox" aria-expanded="false" aria-controls="loc-list" aria-autocomplete="list" autocomplete="off" placeholder="Search, or choose on the map" value="${esc(draft.location || '')}" ${a}>${chevron}<ul role="listbox" id="loc-list" aria-label="Locations" hidden></ul></div>` })}</div>
      ${field({ id: 'spot', label: '<span id="spot-name">Room or floor (optional)</span>', max: 40, value: draft.spot || '' })}
      <aside class="detail-tips" aria-label="How to describe the fault"><strong>Be detailed and specific</strong><ul><li>What exactly is broken?</li><li>Where is it, and which one?</li><li>When did it start?</li><li>Is it dangerous?</li></ul></aside>
      ${field({ id: 'description', label: 'Description', type: 'textarea', rows: 4, required: true, max: 500, value: draft.description || '', hint: 'For example: the second light after the junction, on the left, has been off since Monday.' })}
</div><div class="side-map">${photoField('photo', 'Photo of the fault (optional)')}
      ${mapSlot('Tap the exact spot, or pick a building')}<p class="spot-line" id="spot-line" hidden><span>The pin is sent with your report.</span> <button type="button" class="link" id="unpin">Remove pin</button></p><div id="similar" role="status"></div></div></div>
      <div class="acts"><span class="hint" id="saved" role="status"></span><button type="button" class="btn" id="cancel">Cancel</button><button class="btn primary">Submit report</button></div></form>`,
  mount() {
    const val = id => $('#' + id).value.trim();
    let timer, spot = !picked && draft.pos || null, pinning = false;
    /* A camera photo is taken at the fault, so pin where the person is standing. */
    const photo = mountPhoto('photo', fromCamera => { showMap(); if (fromCamera) maps.findMe(); });
    const dirty = () => ids.some(val) || photo.value || spot;
    const nearTo = () => nearest(spot)[0];
    /* Show the questions that fit the kind of place. */
    const arrange = () => {
      const out = outdoors();
      $('#out-part').hidden = !out; $('#in-part').hidden = out; $('#cat-part').hidden = out && !other(); $('#name-part').hidden = !other();
      $('#spot-name').textContent = out ? 'Landmark (optional)' : 'Room or floor (optional)';
      $('.map-hint').textContent = out ? 'Tap the exact spot outdoors' : 'Tap the exact spot, or pick a building';
      $('#report').classList.toggle('outdoors', out);
      $('#pinged').textContent = spot ? `Pinned near ${nearTo()}. Drag the pin to adjust it.` : 'Stand beside it and press this, or tap the spot on the map.';
      if (spot) setError('ping');
    };
    const similar = () => {
      const c = val('category'), l = val('location'), t = val('thing');
      const hits = outdoors() ? (spot && t && !other() ? newest(board().filter(r => r.status !== 'resolved' && r.pos && r.thing === t && metres(r.pos, spot) < 40)).slice(0, 3) : []) : c && l ? newest(board().filter(r => r.status !== 'resolved' && r.category === c && r.location === l)).slice(0, 3) : [];
      const html = hits.length ? `<div class="notice wait"><div><strong>Already reported here?</strong><ul>${hits.map(r => `<li>${esc(r.title)}${r.spot ? ', ' + esc(r.spot) : ''} ${badge(r)}</li>`).join('')}</ul>If yours is a different fault, carry on.</div></div>` : '';
      if ($('#similar').innerHTML !== html) $('#similar').innerHTML = html;
    };
    const wipe = () => { clearTimeout(timer); localStorage.removeItem(draftKey()); };
    const reset = () => { wipe(); $('#report').reset(); $('#place').value = 'inside'; ids.forEach(i => { $('#' + i).value = ''; setError(i); $('#' + i).dispatchEvent(new Event('input', { bubbles: true })); }); wipe(); spot = null; photo.clear(); similar(); showMap(); maps.say(''); $('#restored').hidden = true; $('#saved').textContent = ''; $('#title').focus(); };
    const showMap = () => { maps.set(mapState()); $('#spot-line').hidden = !spot; arrange(); };
    const setLocation = loc => { const l = $('#location'); l.value = loc; l.dispatchEvent(new Event('change', { bubbles: true })); l.dispatchEvent(new Event('input', { bubbles: true })); };
    const mapState = () => ({ counts: tally(board()), selected: !outdoors() && LOCATIONS.includes(val('location')) ? val('location') : '',
      exact: true, key: 'form', spot, photo: () => photo.value, onPick: loc => outdoors() ? pinAt({ ...PLACES[loc] }) : setLocation(loc),
      onSpot: (p, loc) => { if (outdoors()) return pinAt(p); spot = p; pinning = true; if (loc) setLocation(loc); else $('#location').dispatchEvent(new Event('input', { bubbles: true })); pinning = false; showMap(); } });
    const pinAt = p => { spot = p; showMap(); $('#report').dispatchEvent(new Event('input')); };
    maps.mount(mapState());
    $('#spot-line').hidden = !spot; arrange();
    $('#place').addEventListener('change', () => { if (outdoors()) maps.say(''); showMap(); similar(); });
    $('#thing').addEventListener('change', () => { setError('category'); arrange(); similar(); });
    $('#ping').onclick = async e => { setError('ping'); $('#pinged').textContent = 'Finding your location…'; e.target.closest('button').disabled = true; await maps.findMe(); if (!$('#ping')) return; $('#ping').disabled = false; if (spot) arrange(); else { $('#pinged').textContent = $('.map-say').textContent; } $('#ping').focus({ preventScroll: true }); };
    $('#unpin').onclick = () => { spot = null; showMap(); maps.say('Pin removed.'); $('#report').dispatchEvent(new Event('input')); $('[data-view][aria-pressed=true]').focus(); };
    $('#location').addEventListener('change', () => {
      const at = PLACES[val('location')];
      if (!outdoors() && spot && at && !pinning && metres(spot, at) > NEAR) { spot = null; maps.say(`Pin removed, because it was not near ${val('location')}.`); }
      showMap(); });
    mountCombobox($('#location'), $('#loc-list'), LOCATIONS);
    liveRules(rules); similar();
    $('#report').addEventListener('input', e => {
      if (e.target.type === 'file') return;
      similar(); clearTimeout(timer);
      const key = draftKey(), save = () => {
        if (!$('#report')) return;
        if (ids.some(val) || spot) { try { localStorage.setItem(key, JSON.stringify({ ...Object.fromEntries(ids.map(i => [i, val(i)])), place: val('place'), pos: spot })); $('#saved').textContent = 'Draft saved'; } catch { $('#saved').textContent = ''; } }
        else { localStorage.removeItem(key); $('#saved').textContent = ''; }
      };
      timer = setTimeout(save, 300);
    });
    $('#fresh').onclick = reset;
    $('#cancel').onclick = async () => {
      if (dirty()) {
        const r = await dialog({ title: 'Discard this report?', body: '<p>Your unsaved information will be lost.</p>', cancel: 'Keep editing', confirm: 'Discard', safe: true });
        if (r !== 'confirm') return;
      }
      wipe(); location.hash = '#/app/overview';
    };
    const send = async () => {
      let id;
      if (!here.ok) {
        const why = await busy($('#report .primary'), 'Checking location…', checkHere);
        if (why) return void await dialog({ title: 'You are not around KNUST', body: `<p>${esc(why)} Your entries are saved as a draft.</p>`, cancel: '', confirm: 'Close' });
      }
      try {
        const both = { title: val('title'), spot: val('spot'), description: val('description'), photo: photo.value, pos: spot };
        const data = outdoors() ? { ...both, location: OUTDOORS, thing: other() ? val('thing-name') : val('thing'), near: nearTo(), category: other() ? val('category') : THINGS[val('thing')][0] }
          : { ...both, location: val('location'), category: val('category') };
        id = await busy($('#report .primary'), 'Submitting…', () => request(() => createReport(data)));
      } catch (x) {
        const lost = x.message === 'connection';
        const r = await dialog({ title: 'Report not submitted', body: `<p>${lost ? 'The connection was interrupted. Your entries are still available.' : failText(x)}</p>`, cancel: 'Back', confirm: 'Try again' });
        if (r === 'confirm') return send();
        return;
      }
      if (!$('#report')) return;
      const sent = reportById(id);
      wipe(); refreshChrome();
      const r = await dialog({ title: 'Report submitted', body: `<div class="ticket"><div>${icon(sent.category)}<b>${id}</b></div><strong>${esc(sent.title)}</strong><span>${esc(fullLocation(sent))}</span><em class="stamp">Received</em></div><p>Your report ${id} has been received. You can now follow its progress.</p>`, cancel: 'Report another', confirm: 'View my reports' });
      if (r === 'confirm') location.hash = '#/app/reports'; else reset();
    };
    $('#report').addEventListener('submit', e => { e.preventDefault(); if (!$('#report .primary').disabled && checkForm(rules)) send(); });
  } };
}

/* ---------- Report details ---------- */
function tracker(r) {
  const at = r.status === 'resolved' ? 3 : r.status === 'progress' ? 2 : r.tech ? 1 : 0;
  return `<ol class="tracker" aria-label="Progress">${['Received', 'Assigned', 'In progress', 'Resolved'].map((t, i) =>
    `<li class="${i <= at ? 'done' : ''}" ${i === at ? 'aria-current="step"' : ''}><span class="dot" aria-hidden="true"></span>${t}<span class="sr">${i <= at ? ', reached' : ', not yet'}</span></li>`).join('')}</ol>`;
}
function pageDetail(id, base) {
  const u = session.user, r = reportById(id);
  if (!r || !visibleReports().includes(r)) return pageMissing('This report is not available', 'It may not exist, or it may belong to someone else.', `#/app/${homeList()}`, 'Back to list');
  const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  const resolved = r.status === 'resolved';
  let acts = '', hint = '';
  if (u.role === 'admin') {
    acts = `<button type="button" class="btn ${r.tech ? '' : 'primary'}" id="assign" ${resolved ? 'disabled' : ''}>${r.tech ? 'Change technician' : 'Assign technician'}</button><button type="button" class="btn ${r.tech ? 'primary' : ''}" id="status">Update status</button>${r.tech && !resolved ? `<button type="button" class="btn" id="deadline">${r.due ? 'Change' : 'Set'} deadline</button>` : ''}`;
    if (resolved) hint = 'This report is resolved. Update the status to reopen it.';
  }
  if (u.role === 'technician') {
    acts = (r.status === 'pending' ? '<button type="button" class="btn primary" id="start">Start work</button>' : `<button type="button" class="btn" id="note">Add work note</button>`) +
      (r.due && !r.ask && !resolved ? '<button type="button" class="btn" id="more-time">Ask for more time</button>' : '') +
      `<button type="button" class="btn ${r.status === 'pending' ? '' : 'primary'}" id="resolve" ${r.status === 'progress' ? '' : 'disabled'}>Mark resolved</button>`;
    if (r.status === 'pending') hint = 'Start work before marking this task resolved.';
  }
  if (u.role === 'reporter' && !resolved) { acts = pressButton(r); hint = pressHint(r); }
  const pic = (p, alt) => `<a class="pic" href="${p.data}" download="${esc(p.name)}"><img src="${p.data}" alt="${alt}"></a>`;
  return { title: `${r.title} ${r.id}`, html: `<a class="back" href="${lastList(base)}"><span aria-hidden="true">&lt;</span> Back to ${u.role === 'reporter' ? 'my reports' : 'list'}</a>
    ${head(esc(r.title), `${r.id} / Submitted ${fmtDate(r.at)}`, badge(r))}
    <div class="case"><div>${tracker(r)}${earned(r)}${askPanel(r)}<div class="detail"><section class="card"><h2>Issue details</h2><dl>${row('Location', esc(fullLocation(r)))}${row('Category', r.category)}${row('Description', esc(r.description))}
      ${u.role === 'reporter' ? '' : row('Reported by', esc(userById(r.reporter)?.name || 'Unknown'))}${row('Assigned to', r.tech ? esc(userById(r.tech).name) : 'Not assigned')}${dueRow(r)}${r.photo ? row('Photo', pic(r.photo, 'Photo of the fault')) : ''}</dl></section>
    <section class="card tint"><h2>Activity</h2><ol class="activity">${[...r.activity].reverse().map(a =>
      `<li><strong>${a.type}</strong><span>${esc(a.text)}${a.note ? '. ' + esc(a.note) : ''}</span>${a.photo ? pic(a.photo, 'Photo of the completed repair') : ''}${ago(a.at)}</li>`).join('')}</ol></section></div>
    </div>${mapSlot()}</div>
    ${u.role === 'technician' && !resolved ? safetyNote() : ''}${acts ? `<div class="acts">${hint ? `<span class="hint" id="press-hint">${hint}</span>` : ''}${acts}</div>` : ''}`,
  mount() {
    const mapState = { counts: { [r.location]: { pending: 0, progress: 0, resolved: 0, [r.status]: 1 } }, selected: r.location, report: r, reports: [r], exact: true, key: r.id };
    maps.mount(mapState);
    const on = (sel, fn) => $(sel)?.addEventListener('click', fn);
    const finish = (message, undo) => { render(true); $('.page-head .badge')?.classList.add('stamped'); toast(message, undo && revert(undo)); };
    mountDeadlines(r, finish);
    mountPress(r, finish);
    on('#assign', async () => {
      if (!technicians().length) { await dialog({ title: 'No active technicians', body: '<p>Add a technician on the <a href="#/app/staff">Staff accounts</a> page, then assign this report.</p>', cancel: 'Close' }); return; }
      const load = t => db.reports.filter(x => x.tech === t.id && x.status !== 'resolved').length;
      const fits = t => t.trade === r.category;
      const opts = technicians().sort((a, b) => fits(b) - fits(a)).map(t => [t.id, `<strong>${esc(t.name)}</strong><small>${t.trade}${t.id === r.tech ? ', current' : fits(t) ? ', best match' : ''}</small><small class="load"><i style="width:${Math.min(100, load(t) * 12)}%"></i>${plural(load(t), 'open task')}</small>`, t.id === r.tech]);
      let undo, name;
      const res = await dialog({ title: 'Assign technician', confirm: 'Assign', busyLabel: 'Assigning…',
        body: cards({ id: 'tech', label: 'Technician', options: opts, hint: `This is ${/^[AEIOU]/.test(r.category) ? 'an' : 'a'} ${r.category.toLowerCase()} fault.` }) + dueFields(r), onOpen: mountDue,
        onConfirm: async send => {
          if (!checkForm({ tech: rule.required('Select a technician.'), ...dueRules() })) return false;
          const t = $('#tech').value; name = userById(t).name; const when = readDue(r); undo = await send(() => assignReport(id, t, when));
        } });
      if (res === 'confirm') finish(`${name} has been notified.${r.status === 'pending' ? ' The report stays pending until work begins.' : ''}`, undo);
    });
    on('#status', async () => {
      let undo, label;
      const held = r.tech && !userById(r.tech).off;
      const res = await dialog({ title: 'Update report status', confirm: 'Save status',
        body: cards({ id: 'new-status', label: 'Status', cls: 'three', hint: held ? 'The reporter will be notified.' : 'Assign a technician before moving this report forward.',
          options: Object.entries(STATUS).map(([k, v]) => [k, `<i class="dot ${k}"></i>${v}${k === r.status ? '<small>Current</small>' : ''}`, k === r.status || (!held && k !== 'pending')]) }),
        onConfirm: async send => {
          if (!checkForm({ 'new-status': rule.required('Select a status.') })) return false;
          const s = $('#new-status').value; label = STATUS[s]; undo = await send(() => setStatus(id, s));
        } });
      if (res === 'confirm') finish(`${id} is now ${label.toLowerCase()}. The reporter has been notified.`, undo);
    });
    on('#start', async () => {
      let undo;
      const res = await dialog({ title: 'Start work?', body: safetyNote() + '<p>The report will change to In progress and the reporter will receive an update.</p>', confirm: 'Start work', busyLabel: 'Starting…', onConfirm: async send => { undo = await send(() => setStatus(id, 'progress')); } });
      if (res === 'confirm') finish('Work started. The reporter has been notified.', undo);
    });
    on('#note', async () => {
      let undo;
      const res = await dialog({ title: 'Add work note', confirm: 'Save note', body: field({ id: 'work', label: 'Work note', type: 'textarea', required: true, max: 300, hint: 'The reporter can read this note.' }),
        onConfirm: async send => { if (!checkForm({ work: rule.required('Enter a work note.') })) return false; const v = $('#work').value.trim(); undo = await send(() => addNote(id, v)); } });
      if (res === 'confirm') finish('Note added to the activity history.', undo);
    });
    on('#resolve', async () => {
      let undo, photo;
      const res = await dialog({ title: 'Resolve report', confirm: 'Confirm resolved',
        body: photoField('done-photo', 'Photo of the finished repair <span aria-hidden="true">*</span>') + field({ id: 'work', label: 'Work note (optional)', type: 'textarea', max: 300, rows: 3, hint: 'Say what was done. The reporter can read this.' }),
        onOpen: () => { photo = mountPhoto('done-photo', () => {}, true); },
        onConfirm: async send => {
          if (!photo.value) { $('#done-photo-err').textContent = 'Take a photo of the finished repair.'; $('#done-photo-box button').focus(); return false; }
          const v = $('#work').value.trim(); undo = await send(() => setStatus(id, 'resolved', { note: v, photo: photo.value }));
        } });
      if (res === 'confirm') finish('Report resolved. The reporter has been notified.', undo);
    });
  } };
}

/* ---------- Analytics ---------- */
function pageAnalytics(q) {
  const ranges = { 7: 'Last 7 days', 30: 'Last 30 days', 90: 'Last 90 days', all: 'All time' };
  const pick = ranges[q.get('range')] ? q.get('range') : '30';
  const rs = db.reports.filter(r => pick === 'all' || r.at >= Date.now() - pick * DAY);
  const cats = CATEGORIES.map(c => [c, rs.filter(r => r.category === c).length]).filter(([c, n]) => n || c !== 'Other').sort((a, b) => b[1] - a[1]);
  const top = Math.max(1, ...cats.map(c => c[1]));
  return { title: 'Analytics', html: head('Maintenance analytics', 'Monitor reporting activity and repair outcomes.', `<div><label class="sr" for="range">Reporting period</label><select id="range">${['7', '30', '90', 'all'].map(k => `<option value="${k}" ${k === pick ? 'selected' : ''}>${ranges[k]}</option>`).join('')}</select><a class="btn" href="#/app/summary${pick === 'all' ? '' : '?period=' + pick}">Print a summary</a></div>`) +
    tiles([['Total reports', rs.length], ['Pending', count(rs, 'pending')], ['In progress', count(rs, 'progress')], ['Resolved', count(rs, 'resolved')]]) +
    withMap(`<div class="between"><h2>Reports by category</h2></div>${rs.length ? `<ul class="bars">${cats.map(([c, n]) => `<li><a href="#/app/reports?category=${c}" aria-label="${c}: ${plural(n, 'report')}, ${Object.keys(STATUS).map(s => count(rs.filter(r => r.category === c), s) + ' ' + STATUS[s].toLowerCase()).join(', ')}">${icon(c)}<span>${c}</span><span class="bar">${Object.keys(STATUS).map(s => { const k = count(rs.filter(r => r.category === c), s); return k ? `<i class="${s}" style="width:${k / top * 100}%">${k}</i>` : ''; }).join('')}</span><strong>${n}</strong></a></li>`).join('')}</ul><ul class="legend flat"><li class="pending">Pending</li><li class="progress">In progress</li><li class="resolved">Resolved</li></ul>` : '<p>No reports were submitted in this period.</p>'}`, 'Tap a building to see its reports'),
  mount() { maps.mount({ counts: tally(rs), reports: rs, card: placeCard(rs, 'reports'), key: 'analytics' }); $('#range').onchange = e => { keepFocus = '#range'; location.hash = '#/app/analytics?range=' + e.target.value; }; } };
}

/* ---------- Notifications ---------- */
function pageNotifications() {
  const list = myNotifications();
  return { title: 'Notifications', html: head('Notifications', session.user.role === 'reporter' ? 'Updates about your maintenance reports.' : 'Updates about maintenance work.', `<button type="button" class="btn" data-action="read-all" ${unreadCount() ? '' : 'disabled'}>Mark all as read</button>`) +
    (list.length ? `<ul class="note-list">${list.map(n => `<li class="${n.read ? '' : 'unread'}"><div><strong>${esc(n.title)}${n.read ? '' : ' <span class="new">New</span>'}</strong><p>${esc(n.text)}</p>${ago(n.at)}</div>${n.report || n.href ? `<a data-note="${n.id}" href="${noteHref(n)}" aria-label="Open ${n.report || 'Staff accounts'}">Open ${arrow}</a>` : ''}</li>`).join('')}</ul>`
      : empty('No notifications yet', 'Updates appear here when something changes.')) };
}
function readAll() {
  const ids = myNotifications().filter(n => !n.read).map(n => n.id);
  const mark = read => { markRead(ids, read); softRender(); };
  mark(true);
  toast('All notifications marked as read.', () => mark(false));
}

/* ---------- Profile and settings ---------- */
const row = (id, title, text, control) => `<li><div><span id="${id}">${title}</span><p class="hint">${text}</p></div>${control}</li>`;
const sw = (key, on, id) => `<button type="button" class="btn switch" role="switch" aria-checked="${on}" aria-labelledby="${id}" data-switch="${key}"><i aria-hidden="true"></i><b>${on ? 'On' : 'Off'}</b></button>`;
const setSwitch = (b, on) => { b.setAttribute('aria-checked', on); $('b', b).textContent = on ? 'On' : 'Off'; }; // not lastChild: a press adds a wave to the button
function pageSettings() {
  const u = session.user;
  return { title: 'Profile and settings', html: head('Profile and settings', 'Manage your account and preferences.') +
    `<section class="card tint between"><div><h2>${esc(u.name)}</h2><p class="sub">${esc(u.email)}${u.username ? ' / ' + esc(u.username) : ''} / ${ROLES[u.role]}</p></div><button type="button" class="btn" id="edit">Edit profile</button></section>
    <h2>Account preferences</h2><ul class="prefs">${row('p-keys', 'Keyboard shortcuts', 'Press ? on any page to see the list.', sw('shortcuts', u.prefs.shortcuts, 'p-keys'))}
    ${row('p-pass', 'Change password', 'Use at least 8 characters.', '<button type="button" class="btn" id="pass" aria-labelledby="p-pass">Change</button>')}</ul>
    <p class="row"><a href="#/terms?for=${u.role}"><strong>Terms and conditions</strong></a>${u.terms > 1 ? `<span class="hint">You agreed on ${fmtDate(u.terms)}.</span>` : ''}</p>
    ${demoTools()}`,
  mount() {
    mountDemoTools();
    $$('[data-switch=shortcuts]').forEach(b => b.onclick = async () => {
      const on = b.getAttribute('aria-checked') !== 'true';
      setSwitch(b, on);
      try { await act('prefs', { [b.dataset.switch]: on }); } catch (x) { setSwitch(b, !on); toast(failText(x)); }
    });
    $('#edit').onclick = async () => {
      const rules = { 'e-name': rule.required('Enter your full name.') };
      const r = await dialog({ title: 'Edit profile', confirm: 'Save changes', body: field({ id: 'e-name', label: 'Full name', value: u.name, required: true, max: 60, auto: 'name' }) + `<p class="hint">Your email, ${esc(u.email)}, was confirmed when you joined, so it cannot be changed here.${u.role === 'reporter' ? '' : ' An administrator can change it on the Staff accounts page.'}</p>`,
        onOpen: () => liveRules(rules),
        onConfirm: async send => { if (!checkForm(rules)) return false; const name = $('#e-name').value.trim(); await send(() => act('profile', { name })); } });
      if (r === 'confirm') { render(true); toast('Profile updated.'); }
    };
    $('#pass').onclick = async () => {
      const rules = { 'pw-old': (_, v) => v ? '' : 'Enter your current password.', 'pw-new': rule.newPassword, 'pw-again': (_, v) => v && v === $('#pw-new').value ? '' : 'The new passwords do not match.' };
      const r = await dialog({ title: 'Change password', confirm: 'Update password', body: field({ id: 'pw-old', label: 'Current password', type: 'password', required: true, auto: 'current-password' }) + field({ id: 'pw-new', label: 'New password', type: 'password', required: true, auto: 'new-password', hint: 'At least 8 characters. Use one you do not use anywhere else.' }) + field({ id: 'pw-again', label: 'Confirm new password', type: 'password', required: true, auto: 'new-password' }),
        onConfirm: async send => { if (!checkForm(rules)) return false; const old = $('#pw-old').value, password = $('#pw-new').value; await send(() => act('password', { old, password })); } });
      if (r === 'confirm') toast('Password updated.');
    };
  } };
}
const pageAppHelp = () => ({ title: 'Help', html: head('Help', 'Find answers to common questions.') + faqHtml() +
  '<div class="row"><button type="button" class="btn" data-action="shortcuts">Keyboard shortcuts</button><a class="btn" href="#/contact">Contact support</a></div>' });
const pageMissing = (title = 'Page not found', text = 'The address may be mistyped or the page may have moved.', href = '#/', label = 'Go to home') =>
  ({ title, html: head(title, text) + `<a class="btn primary" href="${href}">${label}</a>` });
