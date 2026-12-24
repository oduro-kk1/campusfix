/* Shared pieces: map frame, icons, choice cards, touch waves and count-ups. */
'use strict';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const tally = reports => {
  const c = {};
  reports.forEach(r => { (c[r.location] ??= { pending: 0, progress: 0, resolved: 0 })[r.status]++; });
  return c;
};
const LEGEND = '<ul class="legend"><li class="pending">Waiting</li><li class="progress">Being fixed</li><li class="resolved">All fixed</li></ul>';
const SVG = d => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
/* Satellite and street views, location, full screen, building buttons and a card. plain: the map alone. flat: no 3D, for
   placing a pin exactly. */
const mapSlot = (caption, cls = '') => `<div class="campus ${cls}" data-map>
  <div class="map-bar"><div class="seg" role="group" aria-label="Map view">${[...(cls ? [] : [['3d', '3D']]), ['satellite', 'Satellite'], ['street', cls ? 'Street map' : 'Street']].map(([v, t]) => `<button type="button" data-view="${v}" aria-pressed="${v === 'satellite'}">${t}</button>`).join('')}</div>
    <button type="button" class="tool" data-locate aria-label="Find my location">${SVG('<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>')}</button>
    <button type="button" class="tool" data-full aria-pressed="false" aria-label="Full screen map">${SVG('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>')}</button></div>
  ${caption ? `<p class="map-hint">${caption}</p>` : ''}
  <div class="stage" data-geo></div>
  <p class="map-say" role="status"></p>
  <div class="blocks" role="group" aria-label="Buildings"></div>${LEGEND}
  <section class="map-card" aria-label="Map details" hidden></section></div>`;

/* ---------- Touch and motion ---------- */
addEventListener('pointerdown', e => {
  const t = e.target.closest?.('.btn, .tile, .tabs a, .cards label, .item, .story button, .bars a, .choose');
  if (!t || t.disabled) return;
  const r = t.getBoundingClientRect(), w = document.createElement('span');
  w.className = 'wave'; w.style.left = e.clientX - r.left + 'px'; w.style.top = e.clientY - r.top + 'px';
  t.append(w); setTimeout(() => w.remove(), 600);
});
function countUp(root) {
  if (calm.matches || document.hidden) return;
  $$('.tile strong', root).forEach(s => {
    const n = +s.textContent, t0 = performance.now();
    if (n < 2) return;
    const step = t => { const k = Math.min(1, Math.max(0, (t - t0) / 500)); s.textContent = Math.round(n * (1 - (1 - k) ** 2)); if (k < 1 && s.isConnected) requestAnimationFrame(step); else s.textContent = n; };
    requestAnimationFrame(step);
  });
}

/* ---------- Choice cards: a radio group that reads and writes like one field ---------- */
const ICONS = {
  Electrical: '<path d="M13 2 5 13.5h6L10 22l9-12.5h-6.5z"/>', Plumbing: '<path d="M12 3c4 5 6.5 8 6.5 11.5a6.5 6.5 0 0 1-13 0C5.500 11 8 8 12 3z"/>',
  Furniture: '<path d="M7 3v18M7 13h10v8M7 3h2.500v10"/>', Sanitation: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/>',
  Other: '<path d="M15 3a5.500 5.500 0 0 0-5 7.500L3.500 17a2.500 2.500 0 0 0 3.500 3.500L13.500 14A5.500 5.500 0 0 0 21 9l-3 2.500-3-1-1-3z"/>',
};
const icon = c => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[c]}</svg>`;
/* options: [value, html, disabled] */
const cards = ({ id, label, options, value = '', hint, cls = '' }) => `<div class="field"><span class="label" id="${id}-label">${label} <span aria-hidden="true">*</span></span>
  <div class="cards ${cls}" id="${id}" data-cards role="radiogroup" aria-labelledby="${id}-label" aria-describedby="${hint ? id + '-hint ' : ''}${id}-err" aria-required="true">${options.map(([v, h, off]) =>
    `<label><input type="radio" name="${id}" value="${v}" ${v === value ? 'checked' : ''} ${off ? 'disabled' : ''}><span class="face">${h}</span></label>`).join('')}</div>
  ${hint ? `<p class="hint" id="${id}-hint">${hint}</p>` : ''}<p class="error" id="${id}-err"></p></div>`;
function upgradeCards(root) {
  $$('[data-cards]', root).forEach(g => {
    Object.defineProperty(g, 'value', { get: () => $('input:checked', g)?.value || '', set: v => $$('input', g).forEach(i => { i.checked = i.value === v; }) });
    g.focus = () => ($('input:checked', g) || $('input:not(:disabled)', g)).focus();
  });
}
