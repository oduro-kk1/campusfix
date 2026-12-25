/* Emails the codes through EmailJS when there is no CampusFix server. With a server, the server sends them.
   The three values below come from the EmailJS dashboard. They are meant to be public;
   never put the EmailJS private key or an email password here. If they are emptied the code is shown on the page.
   Only codes are emailed, and the wording lives in the EmailJS template, so nobody can use the key to send
   text of their own. The template uses {{to_email}}, {{to_name}}, {{code}}, {{username}} and {{valid}}. */
'use strict';

const MAILER = { service: 'service_jvpg7ku', template: 'template_lformhu', key: 'KYBIAh4IJhWSvf2vm' };

const mailer = {
  get on() { return !!(MAILER.service && MAILER.template && MAILER.key); },
  live(to) { return this.on && !unreachable(to); },
  async send(m) {
    try {
      const r = await fetch('https://api.emailjs.com/api/v1.0/email/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
        body: JSON.stringify({ service_id: MAILER.service, template_id: MAILER.template, user_id: MAILER.key, template_params: { to_email: m.to, to_name: m.name, code: m.code, username: m.username, valid: m.valid } }) });
      return r.ok;
    } catch { return false; } // offline, blocked or timed out: the page offers a new code
  },
};
const MAIL_STATE = { sent: 'Sent. If you cannot see it, check your spam folder.', failed: 'This email could not be sent. Check your connection, then send a new code.' };
