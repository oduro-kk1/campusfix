/* Points for students whose reports get fixed, and the button that unlocks when a fault has had no attention for two weeks.
   The rules (POINTS, pressAt, isPressed, pointsOf) are in js/core.js. */
'use strict';

const LEVELS = [[0, 'Newcomer'], [10, 'Campus helper'], [50, 'Campus champion'], [100, 'Campus hero']];
const STAR = '<svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.500l2.900 6 6.600.900-4.800 4.600 1.200 6.500L12 17.400l-5.900 3.100 1.200-6.500L2.500 9.400l6.600-.900z"/></svg>';
const canPress = r => r.status !== 'resolved' && Date.now() >= pressAt(r);

/* Overview, for reporters only. Nobody else sees somebody's points, so there is no ranking. */
function pointsCard() {
  const n = pointsOf(db, session.user.id), at = LEVELS.findLastIndex(l => n >= l[0]), next = LEVELS[at + 1];
  return `<section class="points" aria-labelledby="points">${STAR}<div><h2 id="points">${plural(n, 'point')}<span class="level">${LEVELS[at][1]}</span></h2>
    <p>${next ? `${next[0] - n} more to reach ${next[1]}.` : 'You have reached the highest level.'} You earn ${POINTS} each time a fault you reported is fixed.</p>
    ${next ? `<div class="bar" aria-hidden="true"><i style="width:${100 * (n - LEVELS[at][0]) / (next[0] - LEVELS[at][0])}%"></i></div>` : ''}</div></section>`;
}
const earned = r => r.status === 'resolved' && session.user.id === r.reporter ? `<p class="earned">${STAR}<span>You earned <strong>${POINTS} points</strong> for this report.</span></p>` : '';

/* The reports a reporter can push now, on their Overview. */
function waitingStrip() {
  const rs = db.reports.filter(r => r.reporter === session.user.id && canPress(r)).sort((a, b) => a.at - b.at);
  return rs.length ? `<aside class="due-strip" aria-label="Waiting reports"><p>${icon('pending')}<span><strong>${plural(rs.length, 'report')} ${rs.length === 1 ? 'has' : 'have'} had no attention for two weeks.</strong> You can now apply pressure.</span><a class="btn" href="#/app/reports${rs.length === 1 ? '/' + rs[0].id : '?waiting=1'}">See ${rs.length === 1 ? 'it' : 'them'}</a></p></aside>` : '';
}
/* The line staff see. It goes away once somebody works on the fault. */
function pressedLine(base) {
  const rs = visibleReports().filter(isPressed);
  return rs.length ? `<p>${icon('notifications')}<span><strong>${plural(rs.length, 'report')} under pressure.</strong> ${rs.length === 1 ? `The reporter of ${esc(rs[0].title)} is` : 'The reporters are'} still waiting.</span><a class="btn" href="#/app/${base}${rs.length === 1 ? '/' + rs[0].id : '?pressed=1'}">See ${rs.length === 1 ? 'it' : 'them'}</a></p>` : '';
}

/* Report page: grey until it unlocks, with the date beside it. */
const pressHint = r => canPress(r) ? 'Nobody has worked on this for two weeks. Let the maintenance team know you are still waiting.'
  : `${isPressed(r) ? 'Pressure sent. You can press again' : 'Unlocks'} on ${shortDay(pressAt(r))} if nobody works on it before then.`;
const pressButton = r => `<button type="button" class="btn ${canPress(r) ? 'press' : ''}" id="press" aria-describedby="press-hint" ${canPress(r) ? '' : 'disabled'}>Apply pressure</button>`;
function mountPress(r, finish) {
  $('#press')?.addEventListener('click', async e => {
    try { const undo = await busy(e.target, 'Sending…', () => request(() => undoable('press', { id: r.id }))); finish(`Pressure sent to ${r.tech ? 'the technician and administrators' : 'the administrators'}.`, undo); }
    catch (x) { toast(failText(x)); }
  });
}
