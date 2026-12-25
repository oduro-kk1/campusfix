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
/* 3D campus on satellite or street ground, location, full screen, building buttons and a card. plain: the map alone. */
const mapSlot = (caption, cls = '') => `<div class="campus ${cls}" data-map>
  <div class="map-bar"><div class="seg" role="group" aria-label="Map view">${[['satellite', '3D Satellite'], ['street', '3D Street']].map(([v, t]) => `<button type="button" data-view="${v}" aria-pressed="${v === 'satellite'}">${t}</button>`).join('')}</div>
    <button type="button" class="tool" data-locate aria-label="Find my location">${SVG('<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>')}</button>
    <button type="button" class="tool" data-full aria-pressed="false" aria-label="Full screen map">${SVG('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>')}</button></div>
  ${caption ? `<p class="map-hint">${caption}</p>` : ''}
  <div class="stage" data-geo></div>
  <p class="map-say" role="status"></p>
  <div class="blocks" role="group" aria-label="Buildings"></div>${LEGEND}
  <section class="map-card" aria-label="Map details" hidden></section></div>`;

/* ---------- Touch and motion ---------- */
addEventListener('pointerdown', e => {
  const t = e.target.closest?.('.btn, .fab, .tile, .tabs a, .cards label, .item, .story button, .bars a, .choose');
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
/* Menu and tab icons. Always beside their words, never instead of them. */
Object.assign(ICONS, {
  home: '<path d="M3 11.5 12 4l9 7.5M5.5 9.500V20h13V9.500M10 20v-6h4v6"/>', overview: '<path d="M4 4h7v7H4zM13.500 4H20v4.500h-6.500zM13.500 11.500H20V20h-6.500zM4 14h7v6H4z"/>',
  report: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>', reports: '<path d="M6 3h9l4 4v14H6zM15 3v4h4M9.500 12h6M9.500 16h6"/>',
  assignments: '<circle cx="10" cy="8" r="4"/><path d="M3 20c0-4 3-6 7-6 1.500 0 2.800.300 4 .900M15 19l2 2 4-4.500"/>', analytics: '<path d="M4 20h16M7 16v-5M12 16V5M17 16V9"/>',
  summary: '<path d="M7 9V3h10v6M7 17H4V9h16v8h-3M7 14h10v7H7z"/>',
  staff: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c0-4 2.500-6 6.500-6s6.500 2 6.500 6M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2.300.700 3.500 2.500 3.500 5.500"/>',
  tasks: '<path d="M9 5H5v16h14V5h-4M9 3h6v4H9zM8.500 14l2.500 2.500 4.500-5"/>', notifications: '<path d="M6 16V10a6 6 0 0 1 12 0v6l2 2H4zM10 21h4"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.300-1 .800-1 1.700M12 17v.01"/>', settings: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.500 3-7 8-7s8 2.500 8 7"/>',
  logout: '<path d="M14 4H5v16h9M10 12h11M17 8l4 4-4 4"/>', login: '<path d="M10 4h9v16h-9M3 12h11M10 8l4 4-4 4"/>', signup: '<circle cx="10" cy="8" r="4"/><path d="M3 20c0-4 3-6 7-6s7 2 7 6M19 6v6M16 9h6"/>',
  how: '<circle cx="6" cy="6" r="2.500"/><circle cx="18" cy="18" r="2.500"/><path d="M8.500 6H15a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h6.500"/>', about: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.500v.01"/>', contact: '<path d="M3 6h18v13H3zM3 7l9 7 9-7"/>',
  all: '<path d="M8 6h12M8 12h12M8 18h12M4 6v.01M4 12v.01M4 18v.01"/>', pending: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.500 2"/>', progress: '<path d="M20 12a8 8 0 1 1-2.500-5.800M20 3v4.500h-4.500"/>', resolved: '<circle cx="12" cy="12" r="9"/><path d="M8 12.500l3 3 5.500-6.500"/>',
});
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
