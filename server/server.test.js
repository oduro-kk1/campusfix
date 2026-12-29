/* Run with: npm test (inside the server folder). Starts a real server on a spare port and talks to it as several phones. */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createServer, rules } = require('./index.js'), storage = require('./storage.js');
const { isPressed, pointsOf } = rules;

const PASSWORD = 'tests-only-pass';
const JPG = { name: 'a.jpg', size: '1 KB', data: 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString('base64') };
async function start(t, given) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campusfix-')), store = given || storage.file(dir), mail = [];
  const mode = { fail: false, password: PASSWORD };
  const boot = async () => { const s = await createServer({ store, settings: { DEMO_PASSWORD: mode.password }, send: async m => { if (/@example\./.test(m.to)) return undefined; mail.push(m); return !mode.fail; } }); await new Promise(r => s.listen(0, r)); return s; };
  let server = await boot();
  t.after(() => { server.close(); server.closeAllConnections(); fs.rmSync(dir, { recursive: true, force: true }); });
  const url = () => `http://localhost:${server.address().port}`;
  const phone = () => {
    const p = { token: null, state: null,
      async raw(name, args = {}) { const r = await fetch(`${url()}/api/do/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(p.token && { Authorization: 'Bearer ' + p.token }) }, body: JSON.stringify(args) }); return { status: r.status, ...(await r.json()) }; },
      async do(name, args) { const r = await p.raw(name, args); if (r.status !== 200) throw new Error(r.error); if (r.token) p.token = r.token; p.state = r.state; return r.result; },
      async sync() { const r = await fetch(url() + '/api/state', { headers: p.token ? { Authorization: 'Bearer ' + p.token } : {} }); p.code = r.status; return p.state = await r.json(); },
      login: (email, password = PASSWORD) => p.do('login', { email, password }) };
    return p;
  };
  return { url, phone, mail, mode, restart: async () => { server.close(); server.closeAllConnections(); server = await boot(); } };
}
const FAULT = { title: 'Leaking pipe', category: 'Plumbing', location: 'Unity Hall', spot: 'Room 4', description: 'Water drips from the joint under the sink.' };

test('a report travels from one phone to another and back', async t => {
  const s = await start(t), ama = s.phone(), boss = s.phone(), kwame = s.phone(), kofi = s.phone();
  await ama.login('ama@example.edu'); await boss.login('admin@example.edu'); await kwame.login('kwame.boateng'); await kofi.login('kofi@example.edu');
  const { id } = await ama.do('report', { ...FAULT, photo: JPG });
  assert.ok((await boss.sync()).reports.find(r => r.id === id));
  assert.ok(!(await kwame.sync()).reports.find(r => r.id === id) && !(await kofi.sync()).reports.find(r => r.id === id));
  await boss.do('assign', { id, tech: 'kwame' });
  await kwame.do('status', { id, status: 'progress' });
  await assert.rejects(kwame.do('status', { id, status: 'resolved' }), /photo/);
  await kwame.do('status', { id, status: 'resolved', photo: JPG });
  const r = (await ama.sync()).reports.find(r => r.id === id);
  assert.equal(r.status, 'resolved');
  assert.ok(ama.state.notifications.some(n => /resolved/.test(n.text)));
  const img = await fetch(s.url() + r.photo.data);
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  await s.restart();
  assert.equal((await ama.sync()).reports.find(x => x.id === id).status, 'resolved', 'kept after a restart');
});

test('nobody sees or does more than their role allows', async t => {
  const s = await start(t), out = s.phone(), ama = s.phone(), kwame = s.phone(), boss = s.phone();
  const text = JSON.stringify(await out.sync());
  assert.deepEqual([out.state.users, out.state.reports, out.state.notifications, out.state.pending], [[], [], [], []]);
  assert.ok(!/description|@example|CF-0/.test(text));
  await ama.login('ama@example.edu'); await kwame.login('kwame.boateng'); await boss.login('admin@example.edu');
  assert.ok(ama.state.reports.every(r => r.reporter === 'ama') && kwame.state.reports.every(r => r.tech === 'kwame'));
  for (const p of [ama, kwame, boss]) assert.ok(!/"password"|s1\$|"code"/.test(JSON.stringify(p.state)));
  assert.ok(!JSON.stringify(kwame.state.users.filter(u => u.id !== 'kwame')).includes('@'));
  for (const [p, name, args] of [[ama, 'assign', { id: 'CF-0284', tech: 'kwame' }], [ama, 'status', { id: 'CF-0284', status: 'resolved' }], [kwame, 'addStaff', {}], [kwame, 'report', FAULT], [ama, 'setActive', { id: 'kwame' }], [kwame, 'approve', { id: 'x' }], [ama, 'remind', {}]])
    assert.equal((await p.raw(name, args)).status, 403, name);
  assert.equal((await out.raw('report', FAULT)).status, 401);
  assert.equal((await kwame.raw('status', { id: 'CF-0279', status: 'resolved', photo: JPG })).status, 400, 'someone else’s job');
  assert.equal((await kwame.raw('status', { id: 'CF-0278', status: 'resolved', photo: JPG })).status, 400, 'not started');
  for (const name of ['constructor', '__proto__', 'nothing']) assert.equal((await boss.raw(name)).status, 400, name);
});

test('reports are checked', async t => {
  const s = await start(t), ama = s.phone(); await ama.login('ama@example.edu');
  const bad = more => ama.raw('report', { ...FAULT, ...more }).then(r => assert.equal(r.status, 400, JSON.stringify(more)));
  await bad({ location: 'Accra Mall' }); await bad({ pos: { lat: 5.6, lng: -0.18 } }); await bad({ category: '<b>' }); await bad({ description: 'short' }); await bad({ title: '' });
  await bad({ location: 'Outdoors', thing: 'Street light', near: 'Unity Hall' });
  await bad({ photo: { name: 'x', data: 'javascript:alert(1)' } }); await bad({ photo: { name: 'x', data: 'data:image/jpeg;base64,' + Buffer.from('<svg>').toString('base64') } });
  await ama.do('report', { ...FAULT, location: 'Outdoors', thing: 'Street light', near: 'Unity Hall', pos: { lat: 6.6795, lng: -1.5718 } });
  const at = new Date(); await Promise.all(Array.from({ length: 12 }, (_, i) => ama.do('report', { ...FAULT, title: 'Same moment ' + i })));
  const ids = (await ama.sync()).reports.filter(r => /Same moment/.test(r.title)).map(r => r.id);
  assert.equal(new Set(ids).size, 12, 'reports sent together get their own numbers' + at);
});

test('a student signs up, confirms by email and resets a password', async t => {
  const s = await start(t), p = s.phone(), other = s.phone(), me = { role: 'reporter', name: 'Yaa Test', email: 'Yaa.T@st.knust.edu.gh', password: 'first-pass', agree: true };
  await assert.rejects(p.do('register', { ...me, email: 'yaa@gmail.com' }), /student email/);
  await assert.rejects(p.do('register', { ...me, agree: false }), /terms/);
  const { waiting } = await p.do('register', me);
  assert.equal(waiting.mail.state, 'sent'); assert.equal(waiting.mail.code, undefined);
  assert.equal(s.mail.at(-1).to, 'yaa.t@st.knust.edu.gh');
  await assert.rejects(p.do('resend', { id: waiting.id }), /Wait \d+ seconds/);
  await assert.rejects(p.do('confirm', { id: waiting.id, code: 'nope' }), /4 tries left/);
  assert.ok((await other.login(me.email, me.password)).waiting, 'not in until confirmed');
  await p.do('confirm', { id: waiting.id, code: s.mail.at(-1).code });
  assert.ok(p.token && p.state.users[0].name === 'Yaa Test');

  const sent = s.mail.length;
  assert.deepEqual(await other.do('forgot', { email: 'nobody@st.knust.edu.gh' }), await other.do('forgot', { email: me.email }), 'the same answer either way');
  assert.equal(s.mail.length, sent + 1);
  const code = s.mail.at(-1).code, wrong = code === '000000' ? '111111' : '000000';
  await assert.rejects(other.do('reset', { email: me.email, code: wrong, password: 'second-pass' }), /not right/);
  await assert.rejects(other.do('reset', { email: me.email, code, password: 'short' }), /8 characters/);
  await other.do('reset', { email: me.email, code, password: 'second-pass' });
  await assert.rejects(other.do('reset', { email: me.email, code, password: 'third-pass' }), /not right/, 'used once');
  await p.sync(); assert.equal(p.code, 401, 'signed out everywhere');
  await assert.rejects(other.login(me.email, 'first-pass'), /Incorrect/);
  await other.login(me.email, 'second-pass');
});

test('five wrong reset codes end that code, and the example people are never sent one', async t => {
  const s = await start(t), p = s.phone(), me = { role: 'reporter', name: 'Kay', email: 'kay@st.knust.edu.gh', password: 'first-pass', agree: true };
  const { waiting } = await p.do('register', me); await p.do('confirm', { id: waiting.id, code: s.mail.at(-1).code });
  await p.do('forgot', { email: me.email });
  const code = s.mail.at(-1).code, wrong = code === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) await assert.rejects(p.do('reset', { email: me.email, code: wrong, password: 'second-pass' }));
  await assert.rejects(p.do('reset', { email: me.email, code, password: 'second-pass' }), /not right/);
  assert.deepEqual(await p.do('forgot', { email: 'admin@example.edu' }), {});
});

test('a technician is approved, works, and is deactivated', async t => {
  const s = await start(t), boss = s.phone(), tek = s.phone(); await boss.login('admin@example.edu');
  const me = { role: 'technician', name: 'Tek Man', email: 'tek@gmail.com', trade: 'Electrical', password: 'first-pass', agree: true };
  const { waiting } = await tek.do('register', me);
  await assert.rejects(tek.login(me.email, me.password), /waiting for an administrator/);
  await assert.rejects(tek.do('resend', { id: waiting.id }), /not approved/);
  assert.equal((await boss.sync()).pending.length, 1);
  s.mode.fail = true; assert.equal((await boss.do('approve', { id: waiting.id })).mailed, false, 'the administrator is told the email failed');
  s.mode.fail = false; await boss.do('resend', { id: waiting.id });
  assert.equal(s.mail.at(-1).username, 'tek.man');
  const w = (await tek.login('tek.man', me.password)).waiting;
  await tek.do('confirm', { id: w.id, code: s.mail.at(-1).code });
  await boss.do('assign', { id: 'CF-0283', tech: w.id });
  const { undo } = await boss.do('setActive', { id: w.id, on: false });
  assert.equal((await tek.sync(), tek.code), 401);
  await assert.rejects(tek.login('tek.man', me.password), /deactivated/);
  assert.equal(boss.state.reports.find(r => r.id === 'CF-0283').tech, null);
  await boss.do('undo', { token: undo });
  assert.equal(boss.state.reports.find(r => r.id === 'CF-0283').tech, w.id);
  await assert.rejects(boss.do('setActive', { id: 'admin', on: false }), /your own/);
});

test('undo works once, for the same person, and not over someone else’s change', async t => {
  const s = await start(t), boss = s.phone(), ama = s.phone(), efua = s.phone();
  await boss.login('admin@example.edu'); await ama.login('ama@example.edu'); await efua.login('efua.owusu');
  let { undo } = await boss.do('assign', { id: 'CF-0283', tech: 'kojo' });
  await assert.rejects(ama.do('undo', { token: undo }), /too late/);
  await boss.do('undo', { token: undo });
  assert.equal(boss.state.reports.find(r => r.id === 'CF-0283').tech, null);
  await assert.rejects(boss.do('undo', { token: undo }), /too late/);
  ({ undo } = await boss.do('assign', { id: 'CF-0274', tech: 'efua' }));
  await efua.do('status', { id: 'CF-0274', status: 'progress' });
  await assert.rejects(boss.do('undo', { token: undo }), /changed since/);
});

test('deadlines follow urgency, can be extended, and warn people once', async t => {
  const s = await start(t), boss = s.phone(), kwame = s.phone(), ama = s.phone(), efua = s.phone(), DAY = 864e5;
  await boss.login('admin@example.edu'); await kwame.login('kwame.boateng'); await ama.login('ama@example.edu'); await efua.login('efua.owusu');
  const get = (p, id) => p.state.reports.find(r => r.id === id), day = n => new Date(Date.now() + n * DAY).toISOString().slice(0, 10), at6 = n => Date.parse(day(n) + 'T18:00:00Z');
  const { id } = await ama.do('report', { ...FAULT, title: 'Burst pipe' }), { id: calm } = await ama.do('report', FAULT);
  await boss.do('assignMany', { picks: [[id, 'kwame'], [calm, 'kwame', 'low']] });
  assert.equal(get(boss, id).urgency, 'urgent'); assert.equal(get(boss, id).due, at6(1)); assert.equal(get(boss, calm).due, at6(7));
  await assert.rejects(kwame.do('deadline', { id, day: day(5) }), /not allowed/);
  await assert.rejects(ama.do('askTime', { id, day: day(5), reason: 'x' }), /not allowed/);
  await assert.rejects(efua.do('askTime', { id, day: day(5), reason: 'x' }), /not assigned to you/);
  await assert.rejects(kwame.do('askTime', { id, day: day(5), reason: ' ' }), /Say why/);
  await assert.rejects(kwame.do('askTime', { id, day: day(1), reason: 'Parts' }), /date after/);
  for (const bad of [day(-1), day(90), 'soon', '2026-99-99']) await assert.rejects(boss.do('deadline', { id, day: bad }), /passed|within|Choose a date/);
  await kwame.do('askTime', { id, day: day(5), reason: 'Waiting for a part' });
  await assert.rejects(kwame.do('askTime', { id, day: day(6), reason: 'Again' }), /already asked/);
  await boss.do('answerTime', { id, yes: false }); assert.equal(get(boss, id).due, at6(1));
  await kwame.do('askTime', { id, day: day(5), reason: 'Waiting for a part' });
  const { undo } = await boss.do('answerTime', { id, yes: true }); assert.equal(get(boss, id).due, at6(5)); assert.equal(get(boss, id).ask, undefined);
  await boss.do('undo', { token: undo }); assert.equal(get(boss, id).due, at6(1)); assert.ok(get(boss, id).ask);
  await assert.rejects(boss.do('answerTime', { id: calm, yes: true }), /already been answered/);
  await kwame.do('status', { id, status: 'progress' }); await kwame.do('status', { id, status: 'resolved', photo: JPG });
  assert.equal(get(kwame, id).activity.at(-1).due, at6(1)); assert.equal(get(kwame, id).ask, undefined);
  await boss.do('setActive', { id: 'kwame', on: false }); assert.equal(get(boss, calm).due, undefined);
  const before = boss.state.notifications.length; await boss.do('nudge', {}); await boss.do('nudge', {});
  assert.equal(boss.state.notifications.length, before);
});

test('a changed DEMO_PASSWORD reaches every example person, and nobody else', async t => {
  const s = await start(t), NEW = 'another-tests-pass', people = ['ama@example.edu', 'kofi@example.edu', 'akosua@example.edu', 'admin@example.edu', 'kwame.boateng', 'efua.owusu', 'kojo.mensah'];
  const yaa = s.phone(), boss = s.phone(), code = () => s.mail.at(-1).code;
  const { waiting } = await yaa.do('register', { role: 'reporter', name: 'Yaa Test', email: 'yaa.t@st.knust.edu.gh', password: 'first-pass', agree: true });
  await yaa.do('confirm', { id: waiting.id, code: code() }); await boss.login('admin@example.edu');
  s.mode.password = NEW; await s.restart();
  await boss.sync(); assert.ok(!boss.state.me, 'old session ended');
  await yaa.sync(); assert.ok(yaa.state.me, 'a student stays logged in'); await s.phone().login('yaa.t@st.knust.edu.gh', 'first-pass');
  for (const who of people) { await s.phone().login(who, NEW); await assert.rejects(s.phone().login(who), /Incorrect/); }
  const ama = s.phone(); await ama.login('ama@example.edu', NEW); await ama.do('password', { old: NEW, password: 'chosen-by-ama' });
  await s.restart(); await s.phone().login('ama@example.edu', 'chosen-by-ama');
  s.mode.password = 'short'; await s.restart(); await s.phone().login('kofi@example.edu', NEW);
});

test('a reporter can press for action after two weeks, once, and earns points for a fix', async t => {
  const s = await start(t), akosua = s.phone(), kofi = s.phone(), efua = s.phone(), boss = s.phone(), ID = 'CF-0262'; // given to Efua 22 days ago, never started
  await akosua.login('akosua@example.edu'); await kofi.login('kofi@example.edu'); await efua.login('efua.owusu'); await boss.login('admin@example.edu');
  const mine = p => p.state.reports.find(r => r.id === ID);
  await assert.rejects(kofi.do('press', { id: ID }), /your own/);
  await assert.rejects(kofi.do('press', { id: 'CF-0278' }), /You can apply pressure from/);
  assert.equal((await efua.raw('press', { id: ID })).status, 403);
  const { undo } = await akosua.do('press', { id: ID });
  assert.ok((await efua.sync()).notifications.some(n => /still waiting/.test(n.title)) && (await boss.sync()).notifications.some(n => /still waiting/.test(n.title)));
  await assert.rejects(akosua.do('press', { id: ID }), /You can apply pressure from/);
  await akosua.do('undo', { token: undo }); assert.ok(!mine(akosua).pressed); await akosua.do('press', { id: ID });
  await boss.do('remind', { ids: [ID] }); await akosua.sync(); assert.ok(isPressed(mine(akosua)), 'a reminder is not work');
  await efua.do('status', { id: ID, status: 'progress' }); await akosua.sync(); assert.ok(!isPressed(mine(akosua)));
  const before = pointsOf(akosua.state, 'akosua');
  await efua.do('status', { id: ID, status: 'resolved', photo: JPG }); await akosua.sync();
  assert.equal(pointsOf(akosua.state, 'akosua'), before + 10); assert.match(akosua.state.notifications.at(-1).text, /10 points/);
  await assert.rejects(akosua.do('press', { id: ID }), /already resolved/);
  await boss.do('status', { id: ID, status: 'pending' }); await akosua.sync(); assert.equal(pointsOf(akosua.state, 'akosua'), before, 'reopening takes them back');
});

test('older data gains Ama’s waiting report once, and nothing else changes', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'campusfix-')), store = storage.file(dir), s = await start(t, store), ID = 'CF-0258';
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const old = await store.load(); old.reports = old.reports.filter(r => r.id !== ID); await store.commit(null, old);
  await s.restart();
  const now = await store.load(); assert.equal(now.version, old.version + 1);
  assert.deepEqual(now.reports.filter(r => r.id !== ID), old.reports); assert.deepEqual(now.users, old.users);
  const ama = s.phone(), kwame = s.phone(), find = p => p.state.reports.find(r => r.id === ID);
  await ama.login('ama@example.edu'); await kwame.login('kwame.boateng');
  assert.ok(find(kwame)); await ama.do('press', { id: ID }); assert.ok(isPressed(find(ama)));
  await s.restart(); await ama.sync(); assert.ok(find(ama).pressed, 'a restart leaves it alone');
  assert.equal((await store.load()).reports.filter(r => r.id === ID).length, 1);
});

test('guessing is slowed down and odd requests are refused', async t => {
  const s = await start(t), p = s.phone(); let last;
  for (let i = 0; i < 11; i++) last = await p.raw('login', { email: 'admin@example.edu', password: 'guess' + i });
  assert.equal(last.status, 429);
  const get = u => fetch(s.url() + u);
  assert.equal((await get('/server/index.js')).status, 404); assert.equal((await get('/js/..%2f..%2fserver/package.json')).status, 404); assert.equal((await get('/api/photo/..%2fdb.json')).status, 404);
  assert.equal((await get('/')).status, 200); assert.match(await (await get('/js/config.js')).text(), /location\.origin/);
  const cors = o => fetch(s.url() + '/api/state', { headers: { Origin: o } }).then(r => r.headers.get('access-control-allow-origin'));
  assert.equal(await cors('https://oduro-kk1.github.io'), 'https://oduro-kk1.github.io'); assert.equal(await cors('https://evil.example'), null);
  assert.equal((await fetch(s.url() + '/api/do/login', { method: 'POST', body: '{bad' })).status, 400);
  assert.notEqual((await p.raw('contact', { name: 'x', email: 'a@b.co', message: 'y'.repeat(6e4) }).catch(() => ({ status: 413 }))).status, 200);
});

module.exports = { start };
