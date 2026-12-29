/* The button that unlocks when a fault has had no attention for two weeks. The rules (pressAt, isPressed) are in js/core.js. */
'use strict';

const canPress = r => r.status !== 'resolved' && Date.now() >= pressAt(r);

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
