/* Public and sign-in pages. Each page returns { title, html, mount }. */
'use strict';

const PUBLIC_NAV = [['', 'Home'], ['how-it-works', 'How it works'], ['about', 'About'], ['help', 'Help'], ['contact', 'Contact']];
const DEMO_NOTE = 'Demonstration version: information stays in this browser and no emails are sent.';

function publicLayout(path, content) {
  const u = session.user;
  const links = PUBLIC_NAV.map(([p, t]) => `<a href="#/${p}" ${p === path ? 'aria-current="page"' : ''}>${t}</a>`).join('');
  const account = u ? '<a class="btn primary" href="#/app/overview">Open workspace</a>'
    : '<a class="btn" href="#/login">Log in</a><a class="btn primary" href="#/signup">Sign up</a>';
  return `<header class="pub-head"><a class="brand" href="#/">CampusFix</a>
      <nav class="pub-nav" aria-label="Main">${links}</nav><div class="pub-acts">${account}</div>
      <button type="button" class="menu-btn" data-action="menu" aria-expanded="false" aria-controls="sheet">Menu</button></header>
    <nav id="sheet" class="sheet" aria-label="Menu" hidden><h2>Navigation</h2>${links}${u ? '<a href="#/app/overview">Open workspace</a>' : '<a href="#/login">Log in</a><a href="#/signup">Sign up</a>'}</nav>
    <main id="main" class="pub-main">${content}</main>
    <footer class="pub-foot"><span>CampusFix / Group 62 / CSM 399</span><a href="#/design-principles">Design principles</a><span>${DEMO_NOTE}</span></footer>`;
}
const head = (title, sub, extra = '') => `<div class="page-head"><div><h1 tabindex="-1">${title}</h1><p class="sub">${sub}</p></div>${extra}</div>`;
const reportHref = loc => {
  const extra = loc ? 'loc=' + encodeURIComponent(loc) : '';
  return session.user?.role === 'reporter' ? '#/app/report' + (extra && '?' + extra) : session.user ? '#/app/overview' : '#/login?next=report' + (extra && '&' + extra);
};
const story = steps => `<div class="story" role="group" aria-label="Follow one repair">${steps.map(([s, n, t, d]) =>
  `<button type="button" data-story="${s}" aria-pressed="false"><b>${n}</b><strong>${t}</strong><span>${d}</span></button>`).join('')}</div>`;

function pageHome() {
  const card = loc => {
    const rs = newest(db.reports.filter(r => r.location === loc)), open = rs.filter(r => r.status !== 'resolved').length;
    return `<p>${open ? `${plural(open, 'fault')} still open here.` : rs.length ? 'Everything reported here has been fixed.' : 'No faults reported here.'}</p>
      <ul class="picked">${rs.slice(0, 3).map(r => `<li><span>${icon(r.category)} ${esc(r.title)}</span>${badge(r)}</li>`).join('')}</ul>
      <a class="btn" href="${reportHref(loc)}">Report a fault here</a>`;
  };
  return { title: 'Home', html: `<div class="hero"><div class="hero-copy"><h1 tabindex="-1">A better way to report campus faults.</h1>
    <p class="lead">Report a maintenance problem anywhere on the KNUST campus, follow its progress and know when it has been fixed.</p>
    <div class="row"><a class="btn primary big" href="${reportHref()}">Report an issue</a><a class="btn big" href="#/how-it-works">How it works</a></div></div>
    ${mapSlot('Tap a building to see its faults. These are sample reports.')}</div>
    <h2 class="story-title">How CampusFix helps</h2>
    ${story([[0, '01', 'Report', 'Tell us what needs fixing.'], [2, '02', 'Track', 'Follow your report status.'], [3, '03', 'Resolve', 'Get notified when work is done.']])}`,
  mount() { maps.mount({ counts: tally(db.reports), card, key: 'home' }); } };
}
function pageHow() {
  return { title: 'How it works', html: head('How it works', 'Four steps from reporting a fault to resolution. Choose a step to watch it happen.') +
    `<div class="how">${story([[0, '1', 'Report', 'Add a title, location, category and description.'], [1, '2', 'Assign', 'A facility manager reviews and assigns the report.'], [2, '3', 'Repair', 'The technician starts and completes the work.'], [3, '4', 'Track', 'You receive updates until the report is resolved.']])}
    ${mapSlot('', 'plain')}</div><a class="btn primary big" href="${reportHref()}">Report an issue</a>`,
  mount() { maps.mount({ key: 'how' }); $$('[data-story]')[0].setAttribute('aria-pressed', true); maps.story(0); } };
}
function pageAbout() {
  return { title: 'About', html: head('About CampusFix', 'Campus maintenance reporting and management system.') +
    `<p class="lead dark">CampusFix is a campus maintenance reporting and management system. Students and staff submit faults; maintenance personnel carry out repairs; administrators coordinate assignments and monitor progress.</p>
    <a class="btn" href="#/how-it-works">How it works</a>` };
}
const pageHelp = () => ({ title: 'Help', html: head('Help / FAQ', 'Find answers to common questions.') + faqHtml() +
  '<p>Still stuck? <a href="#/contact">Contact support</a></p>' });

function pageContact() {
  const u = session.user;
  const rules = { name: rule.required('Enter your name.'), email: rule.email, message: rule.required('Enter your message.') };
  return { title: 'Contact', html: head('Contact / support', 'Send a question about CampusFix.') +
    `<div class="split"><form novalidate id="contact">${field({ id: 'name', label: 'Name', value: u?.name || '', required: true, auto: 'name' })}
    ${field({ id: 'email', label: 'Email', type: 'email', value: u?.email || '', required: true, auto: 'email' })}
    ${field({ id: 'message', label: 'Message', type: 'textarea', required: true, max: 500 })}
    <p class="error" id="form-err" role="alert"></p><button class="btn primary">Send message</button></form>
    <p class="aside">For urgent safety hazards, contact campus security or the facilities office directly.</p></div>`,
  mount() {
    liveRules(rules);
    submit('#contact', rules, 'Sending…', f => { db.messages.push({ ...f, at: Date.now() }); saveDb(); },
      () => { $('#contact').innerHTML = '<p class="notice" tabindex="-1">Your message has been saved. Thank you for getting in touch.</p>'; $('.notice').focus(); });
  } };
}
/* Validate, show progress, run the work, and explain any failure in the form. */
function submit(selector, rules, label, work, after) {
  $(selector).addEventListener('submit', async e => {
    e.preventDefault();
    if (!checkForm(rules)) return;
    const err = $('#form-err'); err.textContent = '';
    const values = Object.fromEntries(Object.keys(rules).map(k => [k, k.toLowerCase().includes('password') ? $('#' + k).value : $('#' + k).value.trim()]));
    try { const r = await busy($('button.primary', e.target), label, () => request(() => work(values))); after(r, values); }
    catch (x) { err.textContent = failText(x); }
  });
}
const authPage = (title, sub, form, extra = '') => ({ title, html: `<div class="auth"><section class="panel brand-panel"><p class="big">CampusFix</p>
  <p class="lead">A simple way for students and staff to report campus maintenance issues.</p>${extra}</section>
  <section class="auth-form">${head(title, sub)}${form}</section></div>` });
function goAfterLogin(user, next, loc) {
  session.set(user.id);
  location.hash = user.role === 'reporter' && next === 'report' ? '#/app/report' + (loc ? '?loc=' + encodeURIComponent(loc) : '') : '#/app/overview';
}

function pageLogin(q) {
  const demo = [['ama', 'Reporter'], ['kwame', 'Technician'], ['admin', 'Administrator']];
  const rules = { email: rule.email, password: rule.required('Enter your password.') };
  const page = authPage('Log in', 'Students, staff and technicians all log in here.', `<form novalidate id="login">
    ${field({ id: 'email', label: 'Email', type: 'email', required: true, auto: 'username' })}
    ${field({ id: 'password', label: 'Password', type: 'password', required: true, auto: 'current-password' })}
    <div class="between"><label class="check"><input type="checkbox" data-show="password"> Show password</label><a href="#/forgot-password"><strong>Forgot password?</strong></a></div>
    <p class="error" id="form-err" role="alert"></p><button class="btn primary wide">Log in</button></form>
    <p>New to CampusFix? <a href="#/signup">Sign up</a></p>`,
    `<div class="demo"><h2>Demo accounts</h2><p>Choose one to fill in the form.</p>${demo.map(([id, r]) =>
      `<button type="button" class="btn" data-demo="${id}">${r}<span>${esc(userById(id).name)}</span></button>`).join('')}</div>`);
  page.mount = () => {
    liveRules(rules); showPasswords();
    $$('[data-demo]').forEach(b => b.onclick = () => {
      const u = userById(b.dataset.demo);
      $('#email').value = u.email; $('#password').value = u.password; setError('email'); setError('password'); $('#login .primary').focus();
    });
    $('#login').addEventListener('submit', async e => {
      e.preventDefault();
      $('#form-err').textContent = '';
      if (!checkForm(rules)) return;
      const email = $('#email').value.trim().toLowerCase(), pw = $('#password').value;
      try {
        const u = await busy($('#login .primary'), 'Logging in…', () => request(() => db.users.find(x => x.email === email && x.password === pw)));
        if (u?.off) return $('#form-err').textContent = 'This account has been deactivated. Ask a CampusFix administrator to turn it back on.';
        if (u) return goAfterLogin(u, q.get('next'), q.get('loc'));
        setError('password', 'Incorrect email or password.'); $('#password').select();
      } catch (x) { $('#form-err').textContent = failText(x); }
    });
  };
  return page;
}
function showPasswords(root = document) {
  $$('[data-show]', root).forEach(c => c.onchange = () => c.dataset.show.split(' ').forEach(id => { document.getElementById(id).type = c.checked ? 'text' : 'password'; }));
}
function pageSignup() {
  const rules = { name: rule.required('Enter your full name.'), email: v => rule.emailFor('reporter', v) || (db.users.some(u => u.email === v.toLowerCase()) ? 'An account already uses this email. Log in instead.' : ''), password: rule.newPassword };
  const page = authPage('Create account', 'Register as a reporter.', `<form novalidate id="signup">
    ${field({ id: 'name', label: 'Full name', required: true, auto: 'name', max: 60 })}
    ${field({ id: 'email', label: 'KNUST email', type: 'email', required: true, auto: 'username', hint: 'Your student or staff email, ending in st.knust.edu.gh or knust.edu.gh.' })}
    ${field({ id: 'password', label: 'Password', type: 'password', required: true, auto: 'new-password', hint: 'At least 8 characters. This is a demonstration, so do not reuse a real password.' })}
    <label class="check"><input type="checkbox" data-show="password"> Show password</label>
    <p class="error" id="form-err" role="alert"></p><button class="btn primary wide">Create account</button></form>
    <p>Already have an account? <a href="#/login">Log in</a></p><p class="hint">Technicians and administrators do not sign up here. An administrator creates their accounts.</p>`);
  page.mount = () => {
    liveRules(rules); showPasswords();
    submit('#signup', rules, 'Creating account…', f => {
      const u = { id: 'u' + Date.now(), name: f.name, email: f.email.toLowerCase(), password: f.password, role: 'reporter', prefs: { email: true, shortcuts: true } };
      db.users.push(u); saveDb(); return u;
    }, u => { goAfterLogin(u); toast('Account created. Welcome to CampusFix.'); });
  };
  return page;
}
function pageForgot() {
  const page = authPage('Forgot password', 'Enter the email linked to your account.', `<form novalidate id="forgot">
    ${field({ id: 'email', label: 'Email', type: 'email', required: true, auto: 'username' })}
    <p class="error" id="form-err" role="alert"></p><button class="btn primary wide">Send reset link</button></form><p><a href="#/login">Back to log in</a></p>`);
  page.mount = () => {
    liveRules({ email: rule.email });
    submit('#forgot', { email: rule.email }, 'Sending…', () => {}, () => {
      $('.auth-form').innerHTML = head('Password reset', 'Check your email.') +
        `<p class="notice">If an account exists for this email, a password reset link has been sent.</p><p class="hint">${DEMO_NOTE}</p><a class="btn" href="#/login">Back to log in</a>`;
      $('h1').focus();
    });
  };
  return page;
}

/* Where each usability principle appears, for the project write-up. */
const HEURISTICS = [
  ['Visibility of system status', 'A 3D map of KNUST’s buildings that shows where faults are, status labels, a four-stage tracker on every report, unread counts, result counts, and buttons that say what they are doing while they work.'],
  ['Match with the real world', 'Campus building names, everyday fault categories and plain status words. Times read as "2 hours ago".'],
  ['User control and freedom', 'Undo after assigning, changing status or marking notifications read. Escape closes any dialog. Filters live in the address, so Back works.'],
  ['Consistency and standards', 'All three roles share one list, one report page and one dialog layout. The main action is always the solid green button.'],
  ['Error prevention', 'Reports are only taken from people around KNUST, and pins must be inside the campus. The report form warns about similar open reports at the same location. A task cannot be resolved before work starts, or started before it is assigned.'],
  ['Recognition rather than recall', 'Pick a building on the map or search for it, pin the exact spot with a photo, fault types shown as icon cards, visible filter labels, and technicians listed with their trade and current workload.'],
  ['Flexibility and efficiency', 'Keyboard shortcuts for frequent users, summary tiles that open filtered lists, report drafts that save themselves, and an assistant that sums up the reports for administrators at login and drafts assignments for them to approve.'],
  ['Aesthetic and minimalist design', 'The map does the explaining, colour is saved for status, and motion only answers something you did.'],
  ['Help users recover from errors', 'Messages sit beside the field, say what to do next, and never clear what was typed. A lost connection offers Try again.'],
  ['Help and documentation', 'Short answers in Help, hints under the fields that need them, and a shortcut list on the ? key.'],
];
const HCI = [
  ['Fitts’s law', 'Buttons and links in menus are at least 44 pixels tall, and a whole report row can be clicked.'],
  ['Hick’s law', 'Each role sees at most six main menu items, and each screen has one main action.'],
  ['Gestalt grouping', 'Related details share a card; space and dividers separate the rest.'],
  ['Feedback and mapping', 'Every action gives a visible response, and the tracker runs left to right in the order work happens.'],
  ['Accessibility', 'Full keyboard use, visible focus, labels for screen readers, status never shown by colour alone, the map works by touch and from the keyboard, every reported building also has its own button, and reduced motion is respected.'],
  ['Responsive layout', 'Sidebar from 1024 pixels, compact menu on tablets, stacked cards and bottom navigation on phones.'],
];
const pagePrinciples = () => {
  const list = rows => `<dl class="principles">${rows.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl>`;
  return { title: 'Design principles', html: head('Design principles', 'How usability heuristics and HCI principles shaped CampusFix.') +
    `<h2>Nielsen’s ten heuristics</h2>${list(HEURISTICS)}<h2>HCI principles</h2>${list(HCI)}` };
};
