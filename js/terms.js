/* Terms and conditions, one set for everyone and one for each role, and the box people tick to agree. */
'use strict';

const TERMS_DATE = '29 December 2026';
const TERMS = {
  everyone: ['Everyone', [
    ['About CampusFix', 'CampusFix is built and run by KNUST students as a course project. It is not an official university service, and some of the reports it shows are examples. If a repair cannot wait, contact the maintenance office as well.'],
    ['Your account', 'Use your own name and email, keep your password private and do not share your account. You are responsible for what is done with it.'],
    ['Acceptable use', 'Use CampusFix only for maintenance on the KNUST campus. Do not send false, abusive or repeated reports, and do not try to reach pages or data that are not meant for you.'],
    ['Your information', 'CampusFix keeps your name, email, reports, photos and pinned spots. ' + (API ? 'They are stored on the CampusFix server. Administrators can see your reports, and a technician sees your name on the jobs they are given.' : 'They are stored in the browser you use.') + ' When you are sent a code, your name, email and the code go to EmailJS, which delivers it. When you ask for directions, your start point goes to an OpenStreetMap route service.'],
    ['Photos', 'Photograph the fault, not people. Do not upload faces, documents or anything private.'],
    ['Emergencies', 'CampusFix is not an emergency service. For fire, exposed live wires, injury or crime, contact campus security straight away.'],
    ['Breaking these terms', 'An administrator may decline, deactivate or limit an account that breaks these terms.'],
  ]],
  reporter: ['Reporters', [
    ['Honest reports', 'Report only faults you have seen yourself, and describe them truthfully.'],
    ['Detail', 'Name the fault, say exactly where it is and what is wrong. Unclear reports may be delayed.'],
    ['Location', 'CampusFix checks that you are around KNUST before you report. That check is not saved. A spot you pin is saved with your report and seen by the maintenance team.'],
    ['Your safety', 'Never touch, climb or try to repair a fault to report it. Stay back and photograph it from a safe distance.'],
    ['Repair times', 'An expected date is a target and can change. Sending a report does not guarantee a repair by a certain date. You can follow its progress at any time.'],
    ['Points and pressure', 'You earn points when a fault you reported is fixed. They have no cash value, and points gained from false or repeated reports may not count. Use Apply pressure only when a fault still needs fixing.'],
  ]],
  technician: ['Technicians', [
    ['Work in groups', 'Go to every job with at least one other person, and make sure someone knows where you are.'],
    ['Work in daylight', 'Work mostly between 6 am and 6 pm. After dark, attend only urgent faults that an administrator has agreed to.'],
    ['Safe work', 'Do only work you are trained for. Switch off power or water first, use protective equipment, and stop if the place is not safe.'],
    ['Deadlines', 'Try to finish each job by its deadline. Never rush, work alone or work at night to meet one. Ask for more time instead, and say why.'],
    ['Proof of work', 'Take a photo of the finished repair before marking a job resolved. A work note is optional. Never mark a job resolved before it is done.'],
    ['Respect and privacy', 'Knock and identify yourself before entering rooms. Use reporters’ details and photos only for the job.'],
  ]],
  admin: ['Administrators', [
    ['Fair assignment', 'Assign jobs by trade, workload and urgency, and put dangerous faults first.'],
    ['Technician safety', 'Do not send a technician alone, or after dark unless the fault is urgent and a group is going.'],
    ['Deadlines', 'Set realistic deadlines and answer requests for more time promptly. Do not use overdue jobs to shame or rank technicians.'],
    ['Approving accounts', 'Check a technician’s name and email before approving them, and deactivate accounts promptly when people leave.'],
    ['Confidentiality', 'Use names, emails, photos and locations only to manage maintenance. Do not share them outside the team.'],
    ['Assistant', 'Boa’s suggestions follow fixed rules and can be wrong. You are responsible for what you approve.'],
  ]],
};
const termsList = key => `<ol class="terms">${TERMS[key][1].map(([t, d]) => `<li><strong>${t}</strong><p>${d}</p></li>`).join('')}</ol>`;
function pageTerms(q) {
  const pick = Object.hasOwn(TERMS, q.get('for')) ? q.get('for') : 'everyone';
  return { title: 'Terms and conditions', html: head('Terms and conditions', `Everyone follows the first set, plus the one for their role. Last updated ${TERMS_DATE}.`) +
    `<nav class="tabs" aria-label="Who the terms are for">${Object.entries(TERMS).map(([k, [t]]) => `<a href="#/terms?for=${k}" ${k === pick ? 'aria-current="true"' : ''}>${t}</a>`).join('<i aria-hidden="true"></i>')}</nav>
    <h2>${TERMS[pick][0]}</h2>${termsList(pick)}` };
}
const readTerms = role => dialog({ title: 'Terms and conditions', cancel: '', confirm: 'Done', body: `<div class="terms-scroll" tabindex="0" role="region" aria-label="Terms"><h3>Everyone</h3>${termsList('everyone')}<h3>${TERMS[role][0]}</h3>${termsList(role)}</div>` });

/* ---------- Agreeing ---------- */
const agreeBox = role => `<div class="field"><div class="agree"><label class="check"><input type="checkbox" id="agree" aria-describedby="agree-err" aria-required="true"> I agree to the terms</label><button type="button" class="link" data-terms="${role}">Read the terms</button></div><p class="error" id="agree-err"></p></div>`;
const mustAgree = () => $('#agree').checked ? '' : 'Tick the box to agree to the terms.';
document.addEventListener('click', e => { const b = e.target.closest('[data-terms]'); if (b) readTerms(b.dataset.terms); });
/* Accounts made before the terms existed are asked once, before they get in. */
async function agreedToTerms(user) {
  if (user.terms) return true;
  const r = await dialog({ title: 'Please agree to the terms', cancel: 'Not now', confirm: 'Continue', body: `<p>CampusFix now has terms and conditions. You need to agree once to carry on.</p>${agreeBox(user.role)}`,
    onConfirm: async send => { if (!checkForm({ agree: mustAgree })) return false; await send(() => act('agree')); } });
  return r === 'confirm';
}

/* ---------- Technician safety ---------- */
const isDaytime = (h = new Date().getHours()) => h >= 6 && h < 18;
const safetyNote = () => `<aside class="safety" aria-label="Safety"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v5c0 5-3.500 8.500-8 10-4.500-1.500-8-5-8-10V6z"/><path d="M12 8v5M12 16v.5"/></svg><div><strong>${isDaytime() ? 'Go in a group and work in daylight' : 'It is outside daytime hours'}</strong><p>${isDaytime() ? 'Never attend a job alone. Work mostly between 6 am and 6 pm, and tell someone where you are going.' : 'Leave this until after 6 am unless an administrator has agreed it is urgent. If you must go, go in a group and tell someone where you are.'}</p></div></aside>`;
