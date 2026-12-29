/* Routing, page chrome, keyboard shortcuts and cross-tab updates. */
'use strict';

const PUBLIC = { '': pageHome, 'how-it-works': pageHow, about: pageAbout, help: pageHelp, contact: pageContact, login: pageLogin, signup: pageSignup, terms: pageTerms, confirm: pageConfirm, present: pagePresent, 'reset-password': pageReset, 'forgot-password': pageForgot, 'design-principles': pagePrinciples };
const APP = {
  overview: [pageOverview], help: [pageAppHelp], notifications: [pageNotifications], settings: [pageSettings],
  report: [pageReport, 'reporter'], reports: [q => pageList(q, 'reports'), 'reporter', 'admin'],
  assignments: [q => pageList(q, 'assignments'), 'admin'], analytics: [pageAnalytics, 'admin'], summary: [pageSummary, 'admin'], staff: [pageStaff, 'admin'], tasks: [q => pageList(q, 'tasks'), 'technician'],
};
let keepFocus = null, started = false, lastPath = null, listUrl = {};
const lastList = base => listUrl[session.user.id + base] || '#/app/' + base;

/* The floating Report an issue button: for reporters and visitors, except on forms where it would only distract.
   It steps aside while the page's own report button is on screen, or when it would cover a map control. */
const NO_FAB = ['login', 'signup', 'confirm', 'forgot-password', 'reset-password', 'present', 'contact', 'app/report'];
let fabY = 0;
function drawFab(path, quiet) {
  const show = !NO_FAB.includes(path) && (!session.user || session.user.role === 'reporter');
  $('#fab').hidden = !show;
  document.body.classList.toggle('has-fab', show);
  if (show) $('#fab').href = reportHref();
  if (!quiet) { fabY = scrollY; $('#fab').classList.remove('small'); }
  placeFab();
}
function placeFab() {
  const fab = $('#fab');
  if (fab.hidden) return;
  const y = scrollY, moved = y - fabY;
  if (y < 40 || moved < -8) fab.classList.remove('small');
  else if (moved > 8) fab.classList.add('small');
  if (Math.abs(moved) > 8) fabY = y;
  /* offset sizes ignore the slide that hides it, so it does not flicker */
  const right = fab.offsetLeft + fab.offsetWidth, top = fab.offsetTop, bottom = top + fab.offsetHeight;
  const hits = b => { const r = b.getBoundingClientRect(); return r.width && r.bottom > top - 6 && r.top < bottom + 6 && r.right > fab.offsetLeft - 6 && r.left < right + 6; };
  const own = $$('main a.btn.primary').some(a => a.hash === fab.hash && (r => r.width && r.bottom > 60 && r.top < innerHeight - 60)(a.getBoundingClientRect()));
  fab.classList.toggle('away', own || $$('.stage button:not(.shot), .stage [role=group] button, #press, #press-hint').some(hits));
}
let fabWait = 0;
const fabSoon = () => { fabWait ||= requestAnimationFrame(() => { fabWait = 0; placeFab(); }); };
addEventListener('scroll', fabSoon, { passive: true });
addEventListener('resize', fabSoon);

/* quiet: redraw in place without moving focus or scroll. */
function render(quiet) {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  const q = new URLSearchParams(query), parts = path.split('/');
  const y = scrollY;
  let page, html;
  if (parts[0] === 'app') {
    const user = session.user;
    if (API && session.token && !db.version) return $('#root').innerHTML = `<main id="main" class="waking"><h1 tabindex="-1">Opening CampusFix…</h1><p>The first visit in a while can take about a minute.</p></main>`;
    if (!user) return location.replace('#/login' + (parts[1] === 'report' ? '?next=report' : ''));
    const route = Object.hasOwn(APP, parts[1]) && APP[parts[1]], allowed = route && (route.length === 1 || route.includes(user.role));
    if (!allowed) page = pageMissing(undefined, 'This page does not exist in your workspace.', '#/app/overview', 'Go to overview');
    else if (parts[2]) page = pageDetail(parts[2], parts[1]);
    else {
      page = route[0](q);
      if (['reports', 'tasks', 'assignments'].includes(parts[1])) listUrl[user.id + parts[1]] = location.hash;
    }
    html = appLayout(parts[1], page.html);
  } else {
    if (session.user && ['login', 'signup', 'confirm'].includes(path)) return location.replace('#/app/overview');
    page = Object.hasOwn(PUBLIC, path) ? PUBLIC[path](q) : pageMissing();
    html = publicLayout(path, page.html);
  }
  maps.stop();
  window.speechSynthesis?.cancel();
  $('#root').innerHTML = html;
  document.title = page.title + ' | CampusFix';
  upgradeCards($('#root'));
  page.mount?.();
  if (path !== lastPath && !quiet) { $('#main').classList.add('enter'); countUp($('#main')); }
  lastPath = path;
  if (quiet) scrollTo(0, y);
  else if (keepFocus) { scrollTo(0, y); $(keepFocus)?.focus(); }
  else { scrollTo(0, 0); if (started) $('h1')?.focus({ preventScroll: true }); }
  keepFocus = null; started = true;
  drawFab(path, quiet);
  drawPoints();
  if (!quiet) nudge();
}
/* Update counts around a page that holds unsaved typing. */
function refreshChrome() {
  if (!session.user || !$('.shell')) return;
  const n = unreadCount();
  drawPoints(true);
  $('[data-pop="pop-notes"]').textContent = `Notifications (${n})`;
  $('#pop-notes').innerHTML = notesPop();
  $$('a[href="#/app/notifications"] .num').forEach(s => { s.textContent = n; s.hidden = !n; });
}
const editing = () => $('dialog[open]') || $('#report, #contact, .auth') || document.activeElement?.matches('#search, #ask') || $('.pop:not([hidden])') || document.activeElement?.closest('#rec-set');
const softRender = () => editing() ? refreshChrome() : render(true);

function drawBanner() {
  const simulated = sessionStorage.getItem('campusfix.offline') === '1'; // switched on in Settings
  $('#banner').innerHTML = net.down && !net.lost ? '<p>CampusFix cannot reach its server. Trying again…</p>' : net.lost ? `<p>${simulated ? 'Simulated lost connection.' : 'You are offline.'} You can keep typing, but changes will not be sent.</p>${simulated ? '<button type="button" class="link" data-action="reconnect">Reconnect</button>' : ''}` : here.demo ? '<p>Demo location is on. CampusFix is acting as if you are at Prempeh II Library.</p>' : '';
}
function toggleMenu(open) {
  const b = $('.menu-btn'), s = $('#sheet');
  if (!b || !s) return;
  b.setAttribute('aria-expanded', open); b.textContent = open ? 'Close' : 'Menu'; s.hidden = !open;
  document.body.classList.toggle('menu-open', open);
}
async function logout() {
  const r = await dialog({ title: 'Log out of CampusFix?', body: '<p>You can sign in again at any time.</p>', confirm: 'Log out' });
  if (r === 'confirm') { $('#toasts').replaceChildren(); session.set(null); location.hash = '#/login'; }
}
const KEYS = [['/', 'Search the current list'], ['n', 'Report an issue', 'reporter'], ['o', 'Open Overview'], ['r', 'Open your reports or tasks'], ['a', 'Open Notifications'], ['?', 'Show this list'], ['Esc', 'Close a menu or dialog']];
const showShortcuts = () => dialog({ title: 'Keyboard shortcuts', cancel: '', confirm: 'Done', body: `<dl class="keys">${KEYS.filter(k => !k[2] || k[2] === session.user.role).map(([k, t]) => `<div><dt><kbd>${k}</kbd></dt><dd>${t}</dd></div>`).join('')}</dl><p class="hint">You can turn shortcuts off in Profile / Settings.</p>` });

document.addEventListener('click', e => {
  const noted = e.target.closest('[data-note]');
  if (noted) markRead([noted.dataset.note], true);
  if (e.target.closest('.sheet a, .sheet button')) toggleMenu(false);
  /* A link to the page already open does not fire hashchange, so redraw it here. */
  const same = e.target.closest('a[href^="#/"]');
  if (same && same.getAttribute('href') === location.hash) softRender();
  const a = e.target.closest('[data-action]')?.dataset.action;
  if (a === 'skip') { e.preventDefault(); $('h1')?.focus(); }
  if (a === 'menu') toggleMenu($('.menu-btn').getAttribute('aria-expanded') !== 'true');
  if (a === 'logout') logout();
  if (a === 'read-all') readAll();
  if (a === 'shortcuts') showShortcuts();
  if (a === 'reconnect') { net.simulate(false); drawBanner(); const s = $('[data-switch="offline"]'); if (s) setSwitch(s, false); toast('Connection restored.'); }
});
document.addEventListener('keydown', e => {
  if ($('dialog[open]')) return;
  if (e.key === 'Escape') {
    if (closePop(true)) return;
    if ($('.menu-btn')?.getAttribute('aria-expanded') === 'true') { toggleMenu(false); $('.menu-btn').focus(); }
    return;
  }
  const u = session.user;
  if (!u?.prefs.shortcuts || !location.hash.startsWith('#/app') || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input, textarea, select')) return;
  const go = { o: 'overview', r: homeList(), a: 'notifications', n: u.role === 'reporter' && 'report' }[e.key.toLowerCase()];
  if (e.key === '/' && $('#search')) { e.preventDefault(); $('#search').focus(); }
  else if (e.key === '?') showShortcuts();
  else if (go) { e.preventDefault(); location.hash = '#/app/' + go; }
});
/* Something changed in another tab, or on someone else's phone: show it, and announce anything new. */
function refreshed(known, first) {
  if (!session.user) { if (location.hash.startsWith('#/app')) render(); else if (first || !editing()) render(true); return; }
  const fresh = !first && myNotifications().find(n => !known.has(n.id) && !n.read);
  first ? render() : softRender();
  if (fresh && !$('.cheer')) toast(fresh.text); // a cheer already says the fault is fixed
}
const noteIds = () => new Set(db.notifications.map(n => n.id));
addEventListener('storage', e => {
  if (API || e.key !== DB_KEY) return;
  const known = noteIds();
  loadDb(); refreshed(known);
});
/* Ask the server for news every few seconds while the page is being looked at. */
let asking = false;
async function poll() {
  if (asking || document.hidden || net.lost) return;
  asking = true;
  const first = !db.version, wasDown = net.down, known = noteIds();
  try { if (await sync()) refreshed(known, first); } catch { /* the banner says so, and it tries again */ }
  if (wasDown !== net.down) drawBanner();
  asking = false;
}
if (API) {
  setInterval(poll, 6000);
  document.addEventListener('visibilitychange', poll);
  document.addEventListener('signed-out', () => { if (!location.hash.startsWith('#/app')) return; $$('dialog[open]').forEach(d => d.remove()); location.hash = '#/login'; toast('Please log in again.'); });
}
addEventListener('online', drawBanner);
addEventListener('offline', drawBanner);
addEventListener('hashchange', () => { document.body.classList.remove('menu-open'); $$('dialog[open]').forEach(d => $('[data-r="close"]', d).click()); render(); });
drawBanner();
render();
if (API) poll();
