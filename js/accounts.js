/* Getting an account: signing up, confirming an email with a code, and choosing a new password.
   The rules behind these pages are in js/core.js. */
'use strict';

const TRADE_NOTE = { General: 'Any fault' };
const tradeCards = (id, value) => cards({ id, label: 'Trade', cls: 'three', value, hint: 'Used to suggest the right person for each fault.', options: TRADES.map(t => [t, `${icon(t === 'General' ? 'Other' : t)}<strong>${t}</strong>${TRADE_NOTE[t] ? `<small>${TRADE_NOTE[t]}</small>` : ''}`]) });
const requests = () => db.pending.filter(p => p.role === 'technician' && !p.approved);
const invited = () => db.pending.filter(p => p.approved);
/* A quick check while typing. The rules check again, and with a server only it knows every account. */
const emailTaken = (email, except) => [...db.users, ...db.pending.filter(p => p.role !== 'reporter')].some(u => u.id !== except && u.email === email.toLowerCase());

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
    submit('#signup', rules, 'Sending…', v => act('register', { ...v, agree: true }), ({ waiting }, v) => {
      if (v.role === 'reporter') return startConfirm(waiting);
      $('.auth-form').innerHTML = head('Request sent', 'An administrator will check your details.') + `<ol class="steps-next"><li>An administrator approves your name and email.</li><li>You log in with <strong>${esc(v.email)}</strong> and the password you chose.</li><li>You get your username and a code to enter once.</li></ol>
        <a class="btn primary" href="#/login">Back to log in</a>`;
      scrollTo(0, 0); $('h1').focus();
    });
  };
  return page;
}

/* ---------- Confirm ---------- */
const CONFIRM = 'campusfix.confirm';
function startConfirm(waiting) { sessionStorage.setItem(CONFIRM, JSON.stringify(waiting)); location.hash === '#/confirm' ? render() : location.hash = '#/confirm'; }
const mailCard = m => m.code ? `<article class="mail-card"><header><strong>${esc(m.subject)}</strong><span>To ${esc(m.to)} / ${ago(m.at)}</span></header><p>${esc(m.text)}</p>
  ${m.username ? `<p>Username: <strong>${esc(m.username)}</strong></p>` : ''}<p class="code"><span class="sr">Code </span>${m.code}</p></article>`
  : `<article class="mail-card"><header><strong>${esc(m.subject)}</strong><span>${ago(m.at)}</span></header><p>Your code goes to <strong>${esc(m.to)}</strong>.</p><p class="mail-state" role="status">${MAIL_STATE[m.state] || ''}</p></article>`;
function pageConfirm() {
  let p; try { p = JSON.parse(sessionStorage.getItem(CONFIRM)); } catch { /* saved by an earlier version */ }
  if (!p?.id) return authPage('Nothing to confirm', 'Log in, and if your account still needs a code we will ask for it.', '<div class="row"><a class="btn primary" href="#/login">Log in</a><a class="btn" href="#/signup">Sign up</a></div>');
  const rules = { code: codeRule, ...(!p.terms && { agree: mustAgree }) };
  const page = authPage('Confirm your email', p.mail?.code ? 'Enter the 6-digit code from your message.' : `Enter the 6-digit code we emailed to ${esc(p.email)}.`, `<form novalidate id="confirm">
    ${field({ id: 'code', label: 'Code', required: true, auto: 'one-time-code' })}
    ${p.terms ? '' : agreeBox(p.role)}
    <p class="error" id="form-err" role="alert"></p><button class="btn primary wide">Confirm and log in</button></form>
    <div class="between"><button type="button" class="link" id="resend">Send a new code</button><a href="#/${p.approved ? 'login' : 'signup'}">${p.approved ? 'Back to log in' : 'Use a different email'}</a></div>
    <section class="inbox-peek" aria-label="Your message"><p class="hint"><strong>Your message</strong></p><div id="peek">${p.mail ? mailCard(p.mail) : ''}</div></section>`);
  page.mount = () => {
    $('#code').inputMode = 'numeric';
    liveRules(rules);
    submit('#confirm', rules, 'Confirming…', f => act('confirm', { id: p.id, code: f.code.replace(/\s/g, ''), agree: true }), async r => {
      sessionStorage.removeItem(CONFIRM); await goAfterLogin(r.login); sessionStorage.setItem('campusfix.new', 1); toast('Email confirmed. Welcome to CampusFix.');
    });
    $('#resend').onclick = async e => {
      $('#form-err').textContent = '';
      try { const { waiting } = await busy(e.target, 'Sending…', () => request(() => act('resend', { id: p.id }))); startConfirm(waiting); $('#code').focus(); toast('You have a new code. The old one no longer works.'); }
      catch (x) { $('#form-err').textContent = failText(x); }
    };
  };
  return page;
}

/* ---------- Forgot password: ask for a code, then use it to choose a new password ---------- */
const codeRule = v => /^\d{6}$/.test(v.replace(/\s/g, '')) ? '' : 'Enter the 6-digit code.';
const RESET = 'campusfix.reset';
function pageForgot() {
  const page = authPage('Forgot password', 'Enter the email linked to your account and we will send you a code.', `<form novalidate id="forgot">
    ${field({ id: 'email', label: 'Email', type: 'email', required: true, auto: 'username' })}
    <p class="error" id="form-err" role="alert"></p><button class="btn primary wide">Send code</button></form><p><a href="#/login">Back to log in</a></p>`);
  page.mount = () => {
    liveRules({ email: rule.email });
    submit('#forgot', { email: rule.email }, 'Sending…', f => act('forgot', f), (r, f) => { sessionStorage.setItem(RESET, JSON.stringify({ email: f.email, code: r.code, failed: r.mailed === false })); location.hash = '#/reset-password'; });
  };
  return page;
}
function pageReset() {
  let r; try { r = JSON.parse(sessionStorage.getItem(RESET)); } catch { /* start again */ }
  if (!r?.email) return pageForgot();
  const rules = { code: codeRule, password: rule.newPassword, 'password-again': (_, v) => v && v === $('#password').value ? '' : 'The passwords do not match.' };
  const page = authPage('Choose a new password', `If an account uses ${esc(r.email)}, a 6-digit code is on its way there.`, `${r.failed ? `<p class="error">${MAIL_STATE.failed}</p>` : r.code ? `<p class="notice">Your code is <strong>${r.code}</strong>. It works for ${CODE_MINUTES} minutes.</p>` : `<p class="hint">It works for ${CODE_MINUTES} minutes. If you cannot see it, check your spam folder.</p>`}
    <form novalidate id="reset">${field({ id: 'code', label: 'Code', required: true, auto: 'one-time-code' })}
    ${field({ id: 'password', label: 'New password', type: 'password', required: true, auto: 'new-password', hint: 'At least 8 characters. Use one you do not use anywhere else.' })}
    ${field({ id: 'password-again', label: 'Confirm new password', type: 'password', required: true, auto: 'new-password' })}
    <p class="error" id="form-err" role="alert"></p><button class="btn primary wide">Save new password</button></form>
    <div class="between"><button type="button" class="link" id="resend">Send a new code</button><a href="#/forgot-password">Use a different email</a></div>`);
  page.mount = () => {
    $('#code').inputMode = 'numeric';
    liveRules(rules);
    submit('#reset', rules, 'Saving…', f => act('reset', { email: r.email, code: f.code.replace(/\s/g, ''), password: f.password }), () => {
      sessionStorage.removeItem(RESET); location.hash = '#/login'; toast('Your password was changed. Log in with the new one.');
    });
    /* A new code is only sent once the last one is 30 seconds old, so say so instead of claiming it was. */
    $('#resend').onclick = async e => {
      const wait = Math.ceil(((r.at || born) + RESEND_SECONDS * 1000 - Date.now()) / 1000);
      $('#form-err').textContent = wait > 0 ? `A code was just sent. Wait ${plural(wait, 'second')} before asking for another.` : '';
      if (wait > 0) return;
      try { const x = await busy(e.target, 'Sending…', () => request(() => act('forgot', { email: r.email }))); sessionStorage.setItem(RESET, JSON.stringify({ email: r.email, code: x.code, failed: x.mailed === false, at: Date.now() })); render(); toast('If the account exists, a new code was sent. The old one no longer works.'); }
      catch (x) { $('#form-err').textContent = failText(x); }
    };
  };
  const born = Date.now();
  return page;
}
