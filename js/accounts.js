/* Getting an account. Students confirm their KNUST email with a code. Technicians send a request, an
   administrator approves it, and the approval email carries their username and code. Nobody is added to
   db.users until their code is confirmed; until then they wait in db.pending.
   Codes are emailed when js/mailer.js is set up. Until then they are shown on the confirm page. */
'use strict';

const CODE_MINUTES = 15, INVITE_DAYS = 7, MAX_TRIES = 5, RESEND_SECONDS = 30;
const TRADES = ['Electrical', 'Plumbing', 'Furniture', 'Sanitation', 'General'];
const TRADE_NOTE = { General: 'Any fault' };
const tradeCards = (id, value) => cards({ id, label: 'Trade', cls: 'three', value, hint: 'Used to suggest the right person for each fault.', options: TRADES.map(t => [t, `${icon(t === 'General' ? 'Other' : t)}<strong>${t}</strong>${TRADE_NOTE[t] ? `<small>${TRADE_NOTE[t]}</small>` : ''}`]) });

const newId = () => 'u' + Date.now() + crypto.getRandomValues(new Uint16Array(1))[0];
const pendingById = id => db.pending.find(p => p.id === id);
const requests = () => db.pending.filter(p => p.role === 'technician' && !p.approved);
const invited = () => db.pending.filter(p => p.approved);
/* A student who never confirmed can start again with the same email. */
const emailTaken = (email, except) => [...db.users, ...db.pending.filter(p => p.role !== 'reporter')].some(u => u.id !== except && u.email === email.toLowerCase());
function saveOr(before) { if (!saveDb()) { db = JSON.parse(before); throw new Error('storage'); } }

function sendMail(to, subject, text, extra) { db.mail.push({ id: 'm' + Date.now() + db.mail.length, to, subject, text, at: Date.now(), ...extra }); db.mail = db.mail.slice(-40); }
function sendCode(p) {
  p.code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
  p.tries = 0;
  p.until = Date.now() + (p.approved ? INVITE_DAYS * DAY : CODE_MINUTES * 60e3);
  p.approved
    ? sendMail(p.email, 'Your CampusFix account is approved', `Hello ${p.name}. You can now log in to CampusFix as ${ROLES[p.role] === 'Administrator' ? 'an administrator' : 'a technician'}. Confirm your email with the code below, within ${INVITE_DAYS} days.`, { code: p.code, person: p.id, username: p.username })
    : sendMail(p.email, 'Confirm your CampusFix email', `Hello ${p.name}. Enter the code below to finish creating your account. It works for ${CODE_MINUTES} minutes.`, { code: p.code, person: p.id });
  const m = db.mail.at(-1);
  if (mailer.live(m)) { m.state = 'sending'; setTimeout(() => mailer.send(m.id)); } // after the change is saved
}

function register({ role, name, email, trade, password }) {
  const problem = rule.emailFor(role, email);
  if (problem || !['reporter', 'technician'].includes(role)) throw new Error(problem || 'Choose what you are signing up as.');
  if (emailTaken(email)) throw new Error('An account or request already uses this email.');
  const before = JSON.stringify(db), p = { id: newId(), role, name, email: email.toLowerCase(), password, at: Date.now(), terms: Date.now(), ...(role === 'technician' && { trade }) };
  db.pending = db.pending.filter(x => x.email !== p.email);
  db.pending.push(p);
  if (role === 'reporter') sendCode(p);
  else {
    sendMail(p.email, 'We received your request', `Hello ${name}. An administrator will check your name and email. Log in with this email once they approve it.`);
    tellAdmins('Technician request', `${name} (${trade}) is waiting for your approval.`);
  }
  saveOr(before);
  return p.id;
}
function tellAdmins(title, text, href = '#/app/staff') {
  db.users.filter(u => u.role === 'admin' && !u.off).forEach(u => { notify(u.id, title, text, null); if (href) db.notifications.at(-1).href = href; });
}
function resend(id) {
  const p = pendingById(id);
  if (!p) throw new Error('This account has already been confirmed or cancelled. Try logging in.');
  const last = db.mail.filter(m => m.person === id).at(-1), wait = last?.state === 'sent' ? Math.ceil((last.at + RESEND_SECONDS * 1000 - Date.now()) / 1000) : 0;
  if (wait > 0) throw new Error(`A code was just sent. Wait ${plural(wait, 'second')} before asking for another.`);
  const before = JSON.stringify(db);
  sendCode(p); saveOr(before);
}
/* The only place an account becomes real. */
function confirmCode(id, code) {
  const p = pendingById(id);
  if (!p) throw new Error('This account has already been confirmed or cancelled. Try logging in.');
  if (p.role !== 'reporter' && !p.approved) throw new Error('An administrator has not approved this account yet.');
  if (p.tries >= MAX_TRIES) throw new Error('Too many wrong codes. Send a new one.');
  if (Date.now() > p.until) throw new Error('This code has expired. Send a new one.');
  if (code !== p.code) {
    p.tries++; saveDb();
    throw new Error(p.tries >= MAX_TRIES ? 'Too many wrong codes. Send a new one.' : `That code is not right. ${plural(MAX_TRIES - p.tries, 'try').replace('trys', 'tries')} left.`);
  }
  const before = JSON.stringify(db), { name, email, username, password, role, trade } = p; // terms were agreed at sign up or on this page
  const u = { id, name, email, password, role, ...(username && { username }), ...(trade && { trade }), terms: p.terms || Date.now(), prefs: { email: true, shortcuts: true } };
  db.pending = db.pending.filter(x => x.id !== id);
  db.users.push(u);
  if (role !== 'reporter') {
    if (p.invitedBy) notify(id, 'Welcome to CampusFix', 'Change your temporary password in Profile / Settings.', null);
    tellAdmins('Account confirmed', `${name} confirmed their email and can now log in.`);
    db.notifications = db.notifications.filter(n => !(n.to === id && n.title === 'Account confirmed'));
  }
  saveOr(before);
  return u;
}

/* ---------- Sign up ---------- */
const SIGNUP = {
  reporter: ['Student email', 'Must end in @st.knust.edu.gh. You confirm it with a code.', 'Create account'],
  technician: ['Email', 'A personal email is fine. You use it to log in once an administrator approves you.', 'Send request'],
};
function pageSignup() {
  const role = () => $('#role').value || 'reporter';
  const rules = {
    role: rule.required('Choose one.'), name: rule.required('Enter your full name.'),
    email: v => rule.emailFor(role(), v) || (emailTaken(v) ? 'An account or request already uses this email.' : ''),
    trade: v => role() === 'technician' && !v ? 'Choose your trade.' : '',
    password: rule.newPassword, 'password-again': (_, v) => v && v === $('#password').value ? '' : 'The passwords do not match.', agree: mustAgree,
  };
  const page = authPage('Create account', 'Students can start right away. Technicians need an administrator’s approval.', `<form novalidate id="signup">
    ${cards({ id: 'role', label: 'I am a', cls: 'two', value: 'reporter', options: [['reporter', '<strong>Student</strong><small>Report faults</small>'], ['technician', '<strong>Technician</strong><small>Repair faults</small>']] })}
    ${field({ id: 'name', label: 'Full name', required: true, auto: 'name', max: 60 })}
    ${field({ id: 'email', label: '<span id="email-name">Student email</span>', type: 'email', required: true, auto: 'email', hint: SIGNUP.reporter[1] })}
    <div id="trade-part" hidden>${tradeCards('trade')}</div>
    ${field({ id: 'password', label: 'Password', type: 'password', required: true, auto: 'new-password', hint: 'At least 8 characters. Use one you do not use anywhere else.' })}
    ${field({ id: 'password-again', label: 'Confirm password', type: 'password', required: true, auto: 'new-password' })}
    ${agreeBox('reporter')}
    <p class="error" id="form-err" role="alert"></p><button class="btn primary wide">Create account</button></form>
    <p>Already have an account? <a href="#/login">Log in</a></p>`);
  page.mount = () => {
    liveRules(rules);
    $('#role').addEventListener('change', () => {
      const [label, hint, button] = SIGNUP[role()];
      $('#email-name').textContent = label; $('#email-hint').textContent = hint; $('#signup .primary').textContent = button;
      $('#trade-part').hidden = role() !== 'technician'; $('[data-terms]').dataset.terms = role(); $('#agree').checked = false;
      if ($('#email').value) setError('email', rules.email($('#email').value.trim()));
    });
    submit('#signup', rules, 'Sending…', register, (id, v) => {
      if (v.role === 'reporter') return startConfirm(id);
      $('.auth-form').innerHTML = head('Request sent', 'An administrator will check your details.') + `<ol class="steps-next"><li>An administrator approves your name and email.</li><li>You log in with <strong>${esc(v.email)}</strong> and the password you chose.</li><li>You get your username and a code to enter once.</li></ol>
        <a class="btn primary" href="#/login">Back to log in</a>`;
      scrollTo(0, 0); $('h1').focus();
    });
  };
  return page;
}

/* ---------- Confirm ---------- */
let prefill = '';
function startConfirm(id, code = '') { prefill = code; sessionStorage.setItem('campusfix.confirm', id); location.hash === '#/confirm' ? render() : location.hash = '#/confirm'; }
const mailCard = (m, act) => mailer.live(m) ? `<article class="mail-card"><header><strong>${esc(m.subject)}</strong><span>${ago(m.at)}</span></header><p>Your code goes to <strong>${esc(m.to)}</strong>.</p><p class="mail-state" role="status">${MAIL_STATE[m.state] || ''}</p></article>` : `<article class="mail-card"><header><strong>${esc(m.subject)}</strong><span>To ${esc(m.to)} / ${ago(m.at)}</span></header><p>${esc(m.text)}</p>
  ${m.username ? `<p>Username: <strong>${esc(m.username)}</strong></p>` : ''}${m.code ? `<p class="code"><span class="sr">Code </span>${m.code}</p>` : ''}${act || ''}</article>`;
function pageConfirm() {
  const id = sessionStorage.getItem('campusfix.confirm'), p = pendingById(id);
  if (!p) return authPage('Nothing to confirm', 'This account may already be confirmed.', '<div class="row"><a class="btn primary" href="#/login">Log in</a><a class="btn" href="#/signup">Sign up</a></div>');
  const latest = () => db.mail.filter(m => m.person === id).at(-1);
  const rules = { code: v => /^\d{6}$/.test(v.replace(/\s/g, '')) ? '' : 'Enter the 6-digit code.', ...(!p.terms && { agree: mustAgree }) };
  const page = authPage('Confirm your email', latest() && mailer.live(latest()) ? `Enter the 6-digit code we emailed to ${esc(p.email)}.` : 'Enter the 6-digit code from your message.', `<form novalidate id="confirm">
    ${field({ id: 'code', label: 'Code', value: prefill, required: true, auto: 'one-time-code' })}
    ${p.terms ? '' : agreeBox(p.role)}
    <p class="error" id="form-err" role="alert"></p><button class="btn primary wide">Confirm and log in</button></form>
    <div class="between"><button type="button" class="link" id="resend">Send a new code</button><a href="#/${p.approved ? 'login' : 'signup'}">${p.approved ? 'Back to log in' : 'Use a different email'}</a></div>
    <section class="inbox-peek" aria-label="Your message"><p class="hint"><strong>Your message</strong></p><div id="peek">${latest() ? mailCard(latest()) : ''}</div></section>`);
  prefill = '';
  page.mount = () => {
    const peek = () => { const p = $('#peek'); if (!p) return document.removeEventListener('mail-state', peek); if (latest()) p.innerHTML = mailCard(latest()); };
    document.addEventListener('mail-state', peek);
    $('#code').inputMode = 'numeric';
    liveRules(rules);
    submit('#confirm', rules, 'Confirming…', f => confirmCode(id, f.code.replace(/\s/g, '')), u => {
      sessionStorage.removeItem('campusfix.confirm'); goAfterLogin(u); toast('Email confirmed. Welcome to CampusFix.');
    });
    $('#resend').onclick = async e => {
      $('#form-err').textContent = '';
      try { await busy(e.target, 'Sending…', () => request(() => resend(id))); $('#peek').innerHTML = mailCard(latest()); $('#code').value = ''; $('#code').focus(); toast('You have a new code. The old one no longer works.'); }
      catch (x) { $('#form-err').textContent = failText(x); }
    };
  };
  return page;
}

/* ---------- Messages: everything the site would email, opened from the presenter page ---------- */
function pageInbox() {
  const list = [...db.mail].reverse();
  const usable = m => m.code && !mailer.live(m) && pendingById(m.person)?.code === m.code && !session.user;
  return { title: 'Messages', html: `<div class="inbox">${head('Messages', 'Confirmations and account updates from CampusFix.')}
    ${list.length ? list.map(m => mailCard(m, usable(m) ? `<button type="button" class="btn primary" data-confirm="${m.person}">Confirm and log in</button>` : '')).join('') : empty('No messages yet', 'Sign up, or approve a technician, and the message will appear here.', '<a class="btn" href="#/signup">Sign up</a>')}</div>`,
  mount() { $$('[data-confirm]').forEach(b => b.onclick = () => startConfirm(b.dataset.confirm, pendingById(b.dataset.confirm)?.code)); } };
}
