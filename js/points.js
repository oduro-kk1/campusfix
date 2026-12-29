/* Points for students: a small star counter in the top bar, a level path that opens from it, and a short cheer when a fault is fixed.
   How points are earned is in js/core.js. Only the student sees them, so there is no ranking. */
'use strict';

const LEVELS = [[0, 'Newcomer', 'Everybody starts here.'], [10, 'Campus helper', 'Your first fault was fixed.'], [50, 'Campus champion', 'Five faults fixed because you spoke up.'], [100, 'Campus hero', 'Ten faults fixed. The campus is better for it.']];
const STAR = '<svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.500l2.900 6 6.600.900-4.800 4.600 1.200 6.500L12 17.400l-5.900 3.100 1.200-6.500L2.500 9.400l6.600-.900z"/></svg>';
const LOCK = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5.500 11h13v9h-13z"/></svg>';
const isReporter = () => session.user?.role === 'reporter';
const myPoints = () => pointsOf(db, session.user.id);
const levelAt = n => LEVELS.findLastIndex(l => n >= l[0]);
const fixedAt = r => r.activity.findLast(a => a.type === 'Resolved')?.at || r.at;
const myFixed = () => db.reports.filter(r => r.reporter === session.user.id && r.status === 'resolved').sort((a, b) => fixedAt(b) - fixedAt(a));

const pointsChip = () => isReporter() ? `<button type="button" class="pts" data-points aria-haspopup="dialog">${STAR}<b></b></button>` : '';
const earned = r => r.status === 'resolved' && session.user.id === r.reporter ? `<button type="button" class="earned" data-points aria-haspopup="dialog">${STAR}<span><strong>+${POINTS} points</strong> for this report</span></button>` : '';

/* Small sparks that fly out of something and disappear. */
function sparks(from, n = 10) {
  if (calm.matches || !from) return;
  const box = from.getBoundingClientRect(), home = from.closest('dialog') || document.body;
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i'), a = 2 * Math.PI * (i + Math.random() * .6) / n, far = 34 + Math.random() * 30;
    s.className = 'spark'; s.style.cssText = `left:${box.left + box.width / 2}px;top:${box.top + box.height / 2}px;background:${['#E39B2D', '#52694F', '#3478A8', '#F2C879'][i % 4]}`;
    home.append(s);
    s.animate([{ transform: 'translate(-50%,-50%) scale(1)' }, { transform: `translate(${Math.cos(a) * far}px,${Math.sin(a) * far + 14}px) scale(0)` }], { duration: 650 + Math.random() * 250, easing: 'cubic-bezier(.1,.7,.4,1)' }).finished.finally(() => s.remove());
  }
}
const bounce = el => calm.matches || el?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.350) rotate(-10deg)' }, { transform: 'scale(.920) rotate(5deg)' }, { transform: 'scale(1)' }], { duration: 480, easing: 'ease-out' });
function rollTo(el, from, to) {
  if (calm.matches || from === to) return el.textContent = to;
  const start = performance.now(), step = t => { const k = Math.min(1, (t - start) / 700); el.textContent = Math.round(from + (to - from) * k); if (k < 1 && el.isConnected) requestAnimationFrame(step); };
  requestAnimationFrame(step);
  setTimeout(() => { el.textContent = to; }, 800); // still right when the page is hidden
}

/* Called after each redraw. Points gained since this device last looked get a cheer, once. */
function drawPoints(quiet) {
  const chip = $('.pts');
  if (!chip) return;
  const n = myPoints(), key = 'campusfix.points.' + session.user.id, kept = localStorage.getItem(key), was = kept === null ? n : +kept, gain = n - was;
  chip.classList.toggle('none', !n);
  chip.setAttribute('aria-label', `${plural(n, 'point')}, ${LEVELS[levelAt(n)][1]}. See your progress`);
  if (gain > 0 && (quiet || document.hidden)) return $('b', chip).textContent = was;
  try { localStorage.setItem(key, n); } catch {}
  if (gain <= 0) return $('b', chip).textContent = n;
  rollTo($('b', chip), was, n); bounce($('.star', chip)); sparks($('.star', chip));
  const up = levelAt(n) > levelAt(was), rs = myFixed().slice(0, gain / POINTS);
  const t = document.createElement('div');
  t.className = 'toast cheer';
  t.innerHTML = `${STAR}<span><strong>${up ? `New level: ${LEVELS[levelAt(n)][1]}` : `+${gain} points`}</strong>${rs.length === 1 ? `${esc(rs[0].title)} is fixed. Thank you!` : `${rs.length} of your faults are fixed. Thank you!`}</span><button type="button" data-points>See</button>`;
  t.addEventListener('click', () => t.remove());
  $('#toasts').replaceChildren(t);
  bounce($('.star', t));
  setTimeout(() => t.remove(), 7000);
}

/* The path of levels. Tapping one says what it takes. */
function showPoints() {
  const n = myPoints(), at = levelAt(n), next = LEVELS[at + 1], fixed = myFixed(), waiting = db.reports.filter(r => r.reporter === session.user.id && r.status !== 'resolved').length;
  const done = next ? (n - LEVELS[at][0]) / (next[0] - LEVELS[at][0]) : 1;
  const about = i => { const [need, , text] = LEVELS[i], left = (need - n) / POINTS; return i <= at ? text : `${need - n} points to go. That is ${left} more ${left === 1 ? 'fix' : 'fixes'}.`; };
  return dialog({ title: 'Your points', cancel: 'Close', body: `
    <div class="pts-top"><button type="button" class="ring" style="--p:${done}" aria-label="Tap the star">${STAR}</button><div><p class="big"><b id="pts-n">${n}</b> ${n === 1 ? 'point' : 'points'}</p><p>${next ? `${next[0] - n} to ${next[1]}` : 'Highest level reached'}</p></div></div>
    <div class="path" role="group" aria-label="Levels">${LEVELS.map(([need, name], i) => `<button type="button" class="${i < at ? 'done' : i === at ? 'done now' : ''}" data-level="${i}" aria-pressed="${i === at}"><i>${i <= at ? STAR : LOCK}</i><span>${name}</span><small>${need}</small></button>`).join('')}</div>
    <p class="path-say" role="status"><strong>${LEVELS[at][1]}.</strong> ${about(at)}</p>
    ${fixed.length ? `<h3>Fixed because of you</h3><ul class="got">${fixed.slice(0, 3).map(r => `<li><a href="#/app/reports/${r.id}" data-r="close"><span>${esc(r.title)}</span><b>+${POINTS}</b></a></li>`).join('')}</ul>` : ''}
    <p class="hint">${waiting ? `${plural(waiting, 'open report')} could earn you ${waiting * POINTS} more.` : `You earn ${POINTS} points each time a fault you report is fixed.`}</p>`,
    onOpen: d => {
      rollTo($('#pts-n', d), 0, n);
      $('.ring', d).onclick = e => { bounce(e.currentTarget.firstElementChild); sparks(e.currentTarget, 12); };
      $$('[data-level]', d).forEach(b => b.onclick = () => {
        $$('[data-level]', d).forEach(x => x.setAttribute('aria-pressed', x === b));
        const i = +b.dataset.level; bounce($('i', b)); if (i <= at) sparks($('i', b), 6);
        $('.path-say', d).innerHTML = `<strong>${LEVELS[i][1]}.</strong> ${about(i)}`;
      });
    } });
}
document.addEventListener('click', e => { if (e.target.closest('[data-points]')) showPoints(); });
