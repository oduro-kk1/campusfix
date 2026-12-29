/* Shared interface pieces: formatting, fields, dialogs, toasts, popovers. */
'use strict';

/* The logo: a spanner and a screwdriver, crossed. The name beside it is the text, so this is hidden from screen readers. */
const LOGO = '<svg class="logo" viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="9" fill="#E39B2D"/><g transform="translate(18 18) rotate(45)" fill="#26372B"><circle cy="-10.5" r="5.8"/><path d="M-2.3-8h4.600V11h-4.600z"/><circle cy="11.5" r="4"/><path fill="#E39B2D" d="M-2.3-17.500h4.600v7.200L0-8.800l-2.3-1.500z"/><circle cy="11.5" r="1.5" fill="#E39B2D"/></g><g transform="translate(18 18) rotate(-45)" fill="#26372B" stroke="#E39B2D" stroke-width="1.6" paint-order="stroke"><path d="M-2.7-15.500h5.400l-1 5V3h-3.400v-13.500z"/><rect x="-3.7" y="2.5" width="7.4" height="13.5" rx="3"/></g></svg>';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const fmtDate = t => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const chevron = '<svg class="chev" viewBox="0 0 12 8" aria-hidden="true"><path d="M1 1.5l5 5 5-5"/></svg>';

function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  const text = m < 1 ? 'Just now' : m < 60 ? plural(m, 'minute') + ' ago' : m < 1440 ? plural(Math.floor(m / 60), 'hour') + ' ago'
    : m < 10080 ? plural(Math.floor(m / 1440), 'day') + ' ago' : fmtDate(t);
  return `<time datetime="${new Date(t).toISOString()}" title="${new Date(t).toLocaleString('en-GB')}">${text}</time>`;
}
/* Technicians see waiting work as "Assigned", as in their task tabs. */
function badge(report) {
  const label = report.status === 'pending' && session.user?.role === 'technician' ? 'Assigned' : STATUS[report.status];
  return `<span class="badge ${report.status}">${label}</span>`;
}

/* ---------- Form fields ---------- */
/* Closed eye while the password is hidden, open eye while it can be read. */
const EYE = '<svg class="ico shut" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9.500c2.200 3.300 5.400 5 9 5s6.800-1.700 9-5M5.500 12.500L3.500 15M9.500 14.300L8.700 17.300M14.500 14.300l.8 3M18.500 12.500l2 2.500"/></svg><svg class="ico open" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.500 12C4.700 8 8 6 12 6s7.300 2 9.500 6c-2.200 4-5.500 6-9.500 6s-7.300-2-9.500-6z"/><circle cx="12" cy="12" r="3"/></svg>';
document.addEventListener('click', e => {
  const b = e.target.closest('[data-eye]');
  if (!b) return;
  const show = b.getAttribute('aria-pressed') !== 'true';
  document.getElementById(b.dataset.eye).type = show ? 'text' : 'password';
  b.setAttribute('aria-pressed', show);
});
function field({ id, label, type = 'text', value = '', required, hint, max, options, placeholder, auto, rows = 4, control }) {
  const describe = `aria-describedby="${hint ? id + '-hint ' : ''}${id}-err"`;
  const attrs = `id="${id}" name="${id}" ${describe} ${required ? 'aria-required="true"' : ''} ${max ? `maxlength="${max}"` : ''} ${auto ? `autocomplete="${auto}"` : ''} ${placeholder && !options ? `placeholder="${esc(placeholder)}"` : ''}`;
  const input = control ? control(attrs)
    : options ? `<select ${attrs}>${placeholder ? `<option value="">${esc(placeholder)}</option>` : ''}${options.map(o => {
        const [v, t, off] = Array.isArray(o) ? o : [o, o];
        return `<option value="${esc(v)}" ${v === value ? 'selected' : ''} ${off ? 'disabled' : ''}>${esc(t)}</option>`; }).join('')}</select>`
    : type === 'textarea' ? `<textarea rows="${rows}" ${attrs}>${esc(value)}</textarea>`
    : type === 'password' ? `<div class="pw"><input type="password" value="${esc(value)}" ${attrs}><button type="button" class="eye" data-eye="${id}" aria-label="Show ${label.toLowerCase()}" aria-pressed="false">${EYE}</button></div>`
    : `<input type="${type}" value="${esc(value)}" ${attrs}>`;
  return `<div class="field" data-field="${id}">
    <div class="label-row"><label for="${id}">${label}${required ? ' <span aria-hidden="true">*</span>' : ''}</label>
    ${max ? `<span class="count" data-count="${id}" aria-hidden="true">${value.length} / ${max}</span>` : ''}</div>
    ${input}
    ${hint ? `<p class="hint" id="${id}-hint">${hint}</p>` : ''}
    <p class="error" id="${id}-err"></p></div>`;
}
function setError(id, message = '') {
  const el = document.getElementById(id), err = document.getElementById(id + '-err');
  if (!el || !err) return;
  err.textContent = message;
  message ? el.setAttribute('aria-invalid', 'true') : el.removeAttribute('aria-invalid');
}
/* rules: { id: value => message or '' }. Shows every problem, focuses the first. */
function checkForm(rules) {
  let first = null;
  for (const [id, rule] of Object.entries(rules)) {
    const el = document.getElementById(id), message = rule(el.value.trim(), el.value);
    setError(id, message);
    if (message && !first) first = el;
  }
  first?.focus();
  return !first;
}
/* Check a field when the person leaves it; clear the error as soon as it is right. */
function liveRules(rules) {
  for (const [id, rule] of Object.entries(rules)) {
    const el = document.getElementById(id);
    el.addEventListener('blur', () => { if (el.value) setError(id, rule(el.value.trim(), el.value)); });
    const recheck = () => { if (el.hasAttribute('aria-invalid') && !rule(el.value.trim(), el.value)) setError(id); };
    el.addEventListener('input', recheck); el.addEventListener('change', recheck);
  }
}
const rule = {
  required: message => v => v ? '' : message,
  email: v => !v ? 'Enter an email address.' : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Enter a full email, like name@st.knust.edu.gh.',
  emailFor: (role, v) => rule.email(v) || (!EMAIL_RULES[role] || EMAIL_RULES[role][0].test(v) ? '' : EMAIL_RULES[role][1]),
  newPassword: (_, v) => v.length >= 8 ? '' : 'Use at least 8 characters.',
};
document.addEventListener('input', e => {
  const c = e.target.id && $(`[data-count="${e.target.id}"]`);
  if (c) c.textContent = `${e.target.value.length} / ${e.target.maxLength}`;
});

async function busy(button, label, work) {
  if (button.disabled) return;
  const old = button.innerHTML;
  button.style.minWidth = button.offsetWidth + 'px';
  button.disabled = true; button.classList.add('busy'); button.textContent = label;
  try { return await work(); }
  finally { button.disabled = false; button.classList.remove('busy'); button.innerHTML = old; button.style.minWidth = ''; }
}

/* ---------- Photos ---------- */
function photoField(id, label) {
  return `<div class="field"><span class="label" id="${id}-label">${label}</span>
    <div class="photo" id="${id}-box"></div>
    <input type="file" id="${id}" accept="image/jpeg,image/png" hidden><input type="file" id="${id}-cam" accept="image/jpeg,image/png" capture="environment" hidden aria-hidden="true">
    <p class="error" id="${id}-err" role="alert"></p></div>`;
}
/* Returns an object whose .value is the chosen photo: { name, size, data } or null. */
function mountPhoto(id, onChange = () => {}, cameraOnly) {
  const input = document.getElementById(id), box = document.getElementById(id + '-box'), err = document.getElementById(id + '-err');
  const camera = document.getElementById(id + '-cam'), state = { value: null };
  const draw = () => {
    box.innerHTML = state.value
      ? `<img src="${state.value.data}" alt="Preview of ${esc(state.value.name)}"><div><strong>${esc(state.value.name)}</strong> / ${state.value.size}<br><button type="button" class="link" data-remove>Remove photo</button></div>`
      : `<button type="button" class="choose shoot" aria-describedby="${id}-label"><strong>${SVG('<path d="M4 8h4l2-3h4l2 3h4v11H4z"/><circle cx="12" cy="13" r="3.500"/>')} Take a photo</strong><span>${cameraOnly ? 'Opens the camera on a phone' : 'Opens your camera'}</span></button>${cameraOnly ? '' : `
        <button type="button" class="choose file" aria-describedby="${id}-label"><strong>+ Choose photo</strong><span>JPG or PNG, up to 10 MB</span></button>`}`;
    box.classList.toggle('camera-only', !!cameraOnly);
    $('.file', box)?.addEventListener('click', () => input.click());
    $('.shoot', box)?.addEventListener('click', () => camera.click());
    $('[data-remove]', box)?.addEventListener('click', () => { state.value = null; input.value = ''; draw(); $(cameraOnly ? '.shoot' : '.file', box).focus(); onChange(); });
  };
  [input, camera].forEach(source => source.addEventListener('change', async () => {
    const f = source.files[0];
    if (!f) return;
    err.textContent = '';
    if (!['image/jpeg', 'image/png'].includes(f.type)) err.textContent = 'That file is not a JPG or PNG. Choose a different photo.';
    else if (f.size > 10 * 1048576) err.textContent = 'That photo is larger than 10 MB. Choose a smaller one.';
    else try {
      const bmp = await createImageBitmap(f), k = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
      const c = Object.assign(document.createElement('canvas'), { width: Math.max(1, bmp.width * k), height: Math.max(1, bmp.height * k) });
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
      state.value = { name: f.name, size: f.size > 1e6 ? (f.size / 1048576).toFixed(1) + ' MB' : Math.ceil(f.size / 1024) + ' KB', data: c.toDataURL('image/jpeg', .75) };
      draw(); $('[data-remove]', box).focus({ preventScroll: true }); onChange(source === camera);
    } catch { err.textContent = 'That photo could not be opened. Choose a different one.'; }
    source.value = '';
  }));
  state.clear = () => { state.value = null; draw(); };
  draw();
  return state;
}

/* ---------- Searchable location picker (ARIA combobox) ---------- */
function mountCombobox(input, list, options) {
  let active = -1, shown = [];
  const open = () => !list.hidden;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); active = -1; };
  const draw = query => {
    const q = query.trim().toLowerCase();
    shown = options.filter(o => o.toLowerCase().includes(q));
    list.innerHTML = shown.length ? shown.map((o, i) => `<li role="option" id="${list.id}-${i}" aria-selected="${o === input.value}">${esc(o)}</li>`).join('')
      : '<li class="none" role="option" aria-disabled="true" aria-selected="false">No matching location. Pick the nearest building.</li>';
    list.hidden = false; input.setAttribute('aria-expanded', 'true'); active = -1;
  };
  const mark = i => {
    active = (i + shown.length) % shown.length;
    $$('li', list).forEach((li, n) => li.classList.toggle('active', n === active));
    input.setAttribute('aria-activedescendant', `${list.id}-${active}`);
    list.children[active].scrollIntoView({ block: 'nearest' });
  };
  const pick = i => { input.value = shown[i]; close(); input.dispatchEvent(new Event('change', { bubbles: true })); input.dispatchEvent(new Event('input', { bubbles: true })); close(); };
  input.addEventListener('click', () => open() ? close() : draw(''));
  input.addEventListener('input', e => { if (e.isTrusted) draw(input.value); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open()) draw('');
      if (shown.length) mark(active < 0 ? (e.key === 'ArrowDown' ? 0 : -1) : active + (e.key === 'ArrowDown' ? 1 : -1));
    } else if (e.key === 'Enter' && open()) { e.preventDefault(); if (active >= 0) pick(active); else if (shown.length === 1) pick(0); }
    else if (e.key === 'Escape' && open()) { e.stopPropagation(); close(); }
  });
  input.addEventListener('blur', () => {
    const exact = options.find(o => o.toLowerCase() === input.value.trim().toLowerCase());
    if (exact) input.value = exact;
    close();
  });
  list.addEventListener('mousedown', e => {
    e.preventDefault();
    const i = $$('li', list).indexOf(e.target.closest('li'));
    if (i >= 0 && shown[i]) pick(i);
  });
}

/* ---------- Dialogs ----------
   Resolves 'confirm', 'cancel' or 'close'. onConfirm may return false to stay open. */
function dialog({ title, body = '', confirm, cancel = 'Cancel', busyLabel = 'Saving…', onOpen, onConfirm, safe }) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    const back = document.activeElement;
    d.setAttribute('aria-labelledby', 'dlg-title');
    d.innerHTML = `<form novalidate><div class="dlg-head"><h2 id="dlg-title">${title}</h2>
      <button type="button" class="x" data-r="close" aria-label="Close"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12"/></svg></button></div>
      <div class="dlg-body">${body}</div><p class="error" data-dlg-err role="alert"></p>
      <div class="dlg-foot">${cancel ? `<button type="button" class="btn" data-r="cancel" ${safe ? 'autofocus' : ''}>${cancel}</button>` : ''}
      ${confirm ? `<button type="submit" class="btn primary">${confirm}</button>` : ''}</div></form>`;
    let pending = false;
    const done = r => { if (pending) return; d.close(); d.remove(); if (back?.isConnected) back.focus(); resolve(r); };
    d.addEventListener('cancel', e => { e.preventDefault(); done('close'); });
    d.addEventListener('click', e => { const r = e.target.closest('[data-r]'); if (r) done(r.dataset.r); });
    $('form', d).addEventListener('submit', async e => {
      e.preventDefault();
      if (pending) return;
      if (!onConfirm) return done('confirm');
      const err = $('[data-dlg-err]', d); err.textContent = '';
      const send = work => { pending = true; return busy($('[type=submit]', d), busyLabel, () => request(work)); };
      try { const r = await onConfirm(send, d); pending = false; if (r !== false) done('confirm'); }
      catch (x) { pending = false; err.textContent = failText(x); }
    });
    document.body.append(d);
    d.showModal();
    upgradeCards(d);
    onOpen?.(d);
  });
}
const failText = x => x.message === 'connection' ? 'The connection was interrupted and nothing was changed. Check your connection, then try again.'
  : x.message === 'storage' ? 'This browser has run out of storage. Remove the photo and try again.' : x.message;

/* ---------- Toasts ---------- */
/* Leaves by itself, always: pointing at it or focusing it only holds it for a while, because it can
   appear under a pointer that is not moving. One offering Undo also goes when the page changes. */
/* What the Undo button does: take the change back, redraw, and say how it went. */
const revert = (undo, redraw = () => render(true)) => async () => {
  try { await undo(); redraw(); toast('Change undone.'); } catch (x) { render(true); toast(failText(x)); }
};
function toast(message, undo) {
  const t = document.createElement('div'), born = Date.now(), life = undo ? 6000 : 4000;
  t.className = 'toast' + (undo ? ' undoable' : '');
  t.style.setProperty('--life', life + 'ms');
  t.innerHTML = `<span>${esc(message)}</span>${undo ? '<button type="button" data-undo>Undo</button>' : ''}<button type="button" class="shut" aria-label="Dismiss message">×</button>`;
  let timer;
  const wait = ms => { clearTimeout(timer); timer = setTimeout(() => t.remove(), ms); };
  const hold = () => { t.classList.add('held'); wait(Math.max(0, born + 12000 - Date.now())); }, release = () => wait(1500);
  t.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hold(); });
  t.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') release(); });
  t.addEventListener('focusin', hold); t.addEventListener('focusout', release);
  t.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    clearTimeout(timer); t.remove();
    if (b.matches('[data-undo]')) undo();
  });
  $('#toasts').replaceChildren(t);
  wait(life);
}
addEventListener('hashchange', () => $('.toast.undoable')?.remove());

/* ---------- Popovers: <button data-pop="id"> toggles #id ---------- */
function closePop(refocus) {
  const b = $('[data-pop][aria-expanded="true"]');
  if (!b) return false;
  b.setAttribute('aria-expanded', 'false');
  document.getElementById(b.dataset.pop).hidden = true;
  if (refocus) b.focus();
  return true;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-pop]');
  if (b) {
    const wasOpen = b.getAttribute('aria-expanded') === 'true';
    closePop();
    if (!wasOpen) { b.setAttribute('aria-expanded', 'true'); document.getElementById(b.dataset.pop).hidden = false; }
  } else if (!e.target.closest('.pop') || e.target.closest('.pop a, .pop [data-close]')) closePop();
});
document.addEventListener('focusin', e => { if (!e.target.closest('.pop, [data-pop], dialog')) closePop(); });

/* ---------- FAQ ---------- */
const FAQ = [
  ['How do I report an issue?', 'Log in, choose Report an issue, fill in the form and submit.'],
  ['How do I track a report?', 'Open My reports and choose the report. Its page shows the current status and everything that has happened so far. You also get a notification each time the status changes.'],
  ['Who will repair my issue?', 'A facility manager reviews each report and assigns it to a maintenance technician with the right skills. The report shows who it was assigned to.'],
  ['What do the statuses mean?', 'Pending means the report has been received and work has not started. In progress means a technician is working on it. Resolved means the repair is finished.'],
  ['How do I report a street light, bench or something else outdoors?', 'On Report an issue choose Outdoors, pick what needs fixing or name it yourself, then press Ping my location while you are standing beside it. You can drag the pin to correct it.'],
  ['What makes a good report?', 'Be detailed and specific: what is broken, exactly where it is, when it started and whether it is dangerous. Add a photo if you can do so safely.'],
  ['How do I get an account?', 'Students sign up with their @st.knust.edu.gh email and confirm it with a code. Technicians choose Technician on the Sign up page; an administrator checks their name and email, then they log in to get their username and confirm with a code. Administrators are added by another administrator.'],
  ['I forgot my password. What should I do?', 'Choose Forgot password? on the log in page and enter the email you log in with. You will be sent a code to choose a new one.'],
];
const faqHtml = () => `<div class="faq">${FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>`;
