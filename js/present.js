/* Presenter page, at #/present. Nothing links to it: it holds what the group needs to show CampusFix in class. */
'use strict';

function pagePresent() {
  const people = [['ama', 'Reporter'], ['admin', 'Administrator'], ['kwame', 'Technician']];
  return { title: 'Presenter tools', html: head('Presenter tools', 'Only for showing CampusFix. No page links here, so bookmark it.') +
    `<h2>Log in as</h2><div class="row">${people.map(([id, r]) => `<button type="button" class="btn" data-as="${id}">${r}: ${esc(userById(id)?.name || id)}</button>`).join('')}</div>
    <h2>Tools</h2><ul class="prefs">${row('p-here', 'Act as if on campus', 'Places this tab at Prempeh II Library, so you can report from anywhere.', sw('here', here.demo, 'p-here'))}
    ${row('p-net', 'Lose the connection', 'Shows what happens when a request fails.', sw('offline', sessionStorage.getItem('campusfix.offline') === '1', 'p-net'))}
    ${row('p-reset', 'Start over', 'Deletes the reports and accounts added in this browser and brings back the examples.', '<button type="button" class="btn" id="reset" aria-labelledby="p-reset">Reset</button>')}</ul>
    <div class="row"><a class="btn" href="#/messages">Messages</a><a class="btn" href="#/design-principles">Design principles</a></div>`,
  mount() {
    $$('[data-as]').forEach(b => b.onclick = () => { session.set(null); location.hash = '#/login?as=' + b.dataset.as; });
    $$('[data-switch]').forEach(b => b.onclick = () => {
      const on = b.getAttribute('aria-checked') !== 'true';
      if (b.dataset.switch === 'offline') { net.simulate(on); drawBanner(); } else here.demo = on;
      setSwitch(b, on);
    });
    $('#reset').onclick = async () => {
      const r = await dialog({ title: 'Start over?', body: '<p>All reports, accounts and changes you made in this browser will be deleted. This cannot be undone.</p>', confirm: 'Reset data', safe: true });
      if (r !== 'confirm') return;
      Object.keys(localStorage).filter(k => k.startsWith('campusfix.')).forEach(k => localStorage.removeItem(k));
      sessionStorage.removeItem('campusfix.offline'); session.set(null); loadDb(); drawBanner(); render(true); toast('Everything is back to the start.');
    };
  } };
}
