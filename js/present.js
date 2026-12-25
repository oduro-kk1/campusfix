/* Demo mode: ready-made logins on the Log in page, and tools for showing CampusFix in Settings.
   Both are also together at #/present. */
'use strict';

const DEMO_PEOPLE = [['ama', 'Reporter', 'Ama Mensah', 'ama@example.edu'], ['admin', 'Administrator', 'Abena Sarpong', 'admin@example.edu'], ['kwame', 'Technician', 'Kwame Boateng', 'kwame.boateng@example.com']];
const DEMO_HINT = API ? 'Choose one to fill in the email, then enter your group’s demo password.' : 'Press one to log in.';
const demoLogins = () => `<div class="demo"><h2>Demo accounts</h2><p>${DEMO_HINT}</p>${DEMO_PEOPLE.map(([id, r, n]) => `<button type="button" class="btn" data-demo="${id}">${r}<span>${n}</span></button>`).join('')}</div>`;
function fillDemo(id) {
  const who = DEMO_PEOPLE.find(p => p[0] === id);
  if (!who) return;
  $('#email').value = who[3]; $('#password').value = API ? '' : 'campus123';
  setError('email'); setError('password');
}
const demoTools = () => `<h2>Demonstration tools</h2><ul class="prefs">${row('p-net', 'Simulate a lost connection', 'Shows how CampusFix behaves when a request fails.', sw('offline', sessionStorage.getItem('campusfix.offline') === '1', 'p-net'))}
    ${row('p-here', 'Demo location', 'Acts as if you are at Prempeh II Library, so you can show reporting away from campus.', sw('here', here.demo, 'p-here'))}
    ${API ? '' : row('p-reset', 'Reset sample data', 'Removes all reports and accounts you added in this browser.', '<button type="button" class="btn" id="reset" aria-labelledby="p-reset">Reset</button>')}</ul>`;
function mountDemoTools() {
  $$('[data-switch=offline], [data-switch=here]').forEach(b => b.onclick = () => {
    const on = b.getAttribute('aria-checked') !== 'true';
    if (b.dataset.switch === 'offline') net.simulate(on); else here.demo = on;
    drawBanner(); setSwitch(b, on);
  });
  if ($('#reset')) $('#reset').onclick = async () => {
    const r = await dialog({ title: 'Reset sample data?', body: '<p>All reports, accounts and changes you made in this browser will be deleted. This cannot be undone.</p>', confirm: 'Reset data', safe: true });
    if (r !== 'confirm') return;
    Object.keys(localStorage).filter(k => k.startsWith('campusfix.')).forEach(k => localStorage.removeItem(k));
    sessionStorage.removeItem('campusfix.offline'); session.set(null); loadDb(); drawBanner(); location.hash = '#/login'; toast('Sample data has been reset.');
  };
}
function pagePresent() {
  return { title: 'Presenter tools', html: head('Presenter tools', 'Everything for showing CampusFix, in one place.') +
    `<h2>Log in as</h2><div class="row">${DEMO_PEOPLE.map(([id, r, n]) => `<button type="button" class="btn" data-as="${id}">${r}: ${n}</button>`).join('')}</div>
    ${demoTools()}<div class="row"><a class="btn" href="#/design-principles">Design principles</a></div>`,
  mount() {
    $$('[data-as]').forEach(b => b.onclick = () => { session.set(null); location.hash = '#/login?as=' + b.dataset.as; });
    mountDemoTools();
  } };
}
