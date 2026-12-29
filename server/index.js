/* The CampusFix server. It keeps the accounts and reports, checks every request against the rules in
   js/core.js, and emails the codes. It also serves the website itself, which is handy on one computer.

   Settings (environment variables):
     DATABASE_URL       PostgreSQL address. Without it, data is kept in server/data.
     DEMO_PASSWORD      Password for the example people. Change it and restart to change all of theirs and log them out.
     EMAILJS_SERVICE, EMAILJS_TEMPLATE, EMAILJS_PUBLIC_KEY, EMAILJS_PRIVATE_KEY   For emailing codes.
     SITE_ORIGINS       Other websites allowed to use this server, separated by commas.
     PORT               Set by the host. */
'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const storage = require('./storage.js');

const ROOT = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
/* The browser files have no exports, so run them together and take what is needed. */
const rules = new Function(`${read('knust.js')}\n${read('core.js')}\nreturn { run, viewFor, seed, unreachable, isPressed, pointsOf };`)(), { run, viewFor, seed, unreachable } = rules;

const HOUR = 3600e3, SESSION_DAYS = 7;
const secret = () => crypto.randomBytes(24).toString('base64url');
const digest = t => crypto.createHash('sha256').update(t).digest('hex');
const SCRYPT = { N: 16384, r: 8, p: 1 };
const hash = pw => { const salt = crypto.randomBytes(16).toString('hex'); return `s1$${salt}$${crypto.scryptSync(pw, salt, 32, SCRYPT).toString('hex')}`; };
const NOBODY = hash(secret());
function verify(pw, stored) {
  const [, salt, key] = (stored || NOBODY).split('$'); // the same work for an unknown email, so timing gives nothing away
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), crypto.scryptSync(pw.slice(0, 200), salt, 32, SCRYPT)) && !!stored;
}

/* ---------- Limits, so nobody can guess passwords or use up the emails ---------- */
const hits = new Map();
function limit(key, max, ms, message) {
  const now = Date.now(), list = (hits.get(key) || []).filter(t => now - t < ms);
  if (list.length >= max) throw Object.assign(new Error(message), { plain: true, status: 429 });
  list.push(now); hits.set(key, list);
}
const forget = key => hits.delete(key);
setInterval(() => { const now = Date.now(); for (const [k, l] of hits) if (now - l.at(-1) > 24 * HOUR) hits.delete(k); }, HOUR).unref();
const LATER = 'Too many tries. Wait a few minutes, then try again.';
function guard(name, args, ip) {
  const who = String(args.email || '').trim().toLowerCase().slice(0, 120);
  if (name === 'login') { limit(`login:${ip}:${who}`, 10, HOUR / 4, LATER); limit('login:' + who, 40, HOUR / 4, LATER); }
  if (name === 'forgot') { limit('forgot:' + who, 4, HOUR, 'You have asked for several codes. Wait an hour, then try again.'); limit('forgot-ip:' + ip, 40, HOUR, LATER); }
  if (name === 'reset') limit('reset:' + who, 15, HOUR, LATER);
  if (name === 'resend') limit('resend:' + args.id, 6, HOUR, 'You have asked for several codes. Wait an hour, then try again.');
  if (name === 'register') limit('register:' + ip, 60, HOUR, LATER);
  if (name === 'confirm') limit('confirm:' + args.id, 40, HOUR, LATER);
  if (name === 'contact') limit('contact:' + ip, 20, HOUR, LATER);
}

/* ---------- Email ---------- */
function mailer(settings, log = console.log) {
  const { EMAILJS_SERVICE: service_id, EMAILJS_TEMPLATE: template_id, EMAILJS_PUBLIC_KEY: user_id, EMAILJS_PRIVATE_KEY: accessToken } = settings;
  const ready = service_id && template_id && user_id && accessToken;
  return async m => {
    if (unreachable(m.to)) return undefined;
    if (!ready) { if (settings.DATABASE_URL) { log('Email is not set up, so a code could not be sent.'); return false; } log(`[no email set up] code for ${m.to}: ${m.code}`); return true; }
    try {
      limit('email', 60, HOUR, 'Too many emails.');
      const r = await fetch('https://api.emailjs.com/api/v1.0/email/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ service_id, template_id, user_id, accessToken, template_params: { to_email: m.to, to_name: m.name, code: m.code, username: m.username, valid: m.valid } }) });
      if (!r.ok) log('EmailJS refused an email:', r.status, (await r.text()).slice(0, 200));
      return r.ok;
    } catch (e) { log('An email could not be sent:', e.message); return false; }
  };
}

async function createServer({ store, settings = {}, send = mailer(settings) }) {
  const undos = new Map(), tell = settings.DATABASE_URL ? 'your DEMO_PASSWORD setting' : null;
  let db = await store.load(), line = Promise.resolve();
  if (!db) {
    const password = settings.DEMO_PASSWORD || (tell ? '' : secret().slice(0, 12));
    if (password.length < 10) throw new Error('Set DEMO_PASSWORD to at least 10 characters before the first start. It is the password of the example people, including an administrator.');
    const first = { ...seed(hash(password)), sessions: [], version: 1, demo: hash(password) };
    db = await store.commit(null, first) ? first : await store.load();
    console.log(`Created the example data. Password for the example people: ${tell || password}`);
  }

  /* One change at a time. Work on a copy, save it, and only then let everyone see it. */
  function change(work) {
    const next = line.then(async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const copy = structuredClone(db);
        let out, refused;
        try { out = work(copy); } catch (e) { if (!e.keep) throw e; refused = e; }
        copy.version = db.version + 1;
        if (await store.commit(db, copy)) { db = copy; if (refused) throw refused; return out; }
        db = await store.load(); // another copy of the server saved first
      }
      throw new Error('busy');
    });
    line = next.catch(() => {});
    return next;
  }

  /* When DEMO_PASSWORD has changed since it was last used, give it to every example person and end their sessions.
     It is compared with a scrambled copy, so a restart alone never undoes a password someone changed in Settings. */
  const wanted = settings.DEMO_PASSWORD;
  if (wanted && wanted.length < 10) console.error('DEMO_PASSWORD is shorter than 10 characters, so the example people keep their old password.');
  else if (wanted && !(db.demo && verify(wanted, db.demo))) {
    const examples = new Set(seed('').users.map(u => u.id));
    await change(d => {
      d.users.filter(u => examples.has(u.id)).forEach(u => { u.password = hash(wanted); });
      d.sessions = d.sessions.filter(s => !examples.has(s.user));
      d.demo = hash(wanted);
    });
    console.log('The example people now use the new DEMO_PASSWORD.');
  }
  /* Data made before this example existed gets it once. It gives Ama a report that has waited long enough to press. */
  const older = seed('').reports.find(r => r.id === 'CF-0258');
  if (db.users.some(u => u.id === older.reporter) && !db.reports.some(r => r.id === older.id)) {
    await change(d => { if (!d.reports.some(r => r.id === older.id)) d.reports.push(older); });
    console.log('Added the example report CF-0258.');
  }
  const userOf = token => { const s = token && db.sessions.find(s => s.id === digest(token)); return s && Date.now() - s.at < SESSION_DAYS * 24 * HOUR ? s.user : null; };
  const state = me => { const view = viewFor(db, me), body = JSON.stringify(view); return { ...view, me, version: db.version, tag: digest(body).slice(0, 16) }; };

  async function act(name, args, token, ip) {
    const me = userOf(token);
    guard(name, args, ip);
    if (name === 'logout') { if (token) await change(d => { d.sessions = d.sessions.filter(s => s.id !== digest(token)); }); return { result: {}, state: state(null) }; }
    /* Photos are stored on their own, under names nobody can guess. */
    if (args.photo) {
      const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(args.photo.data || ''), data = m && Buffer.from(m[1], 'base64');
      if (!me || !['report', 'status'].includes(name) || !data || data[0] !== 0xff || data[1] !== 0xd8) throw Object.assign(new Error('That photo could not be read. Take it again.'), { plain: true });
      limit('photo:' + me, 60, HOUR, LATER);
      const id = secret();
      await store.putPhoto(id, data);
      args = { ...args, photo: { ...args.photo, data: '/api/photo/' + id } };
    }
    let outbox, fresh;
    const result = await change(d => {
      outbox = []; fresh = null;
      const env = { id: secret, code: () => String(crypto.randomInt(1e6)).padStart(6, '0'), hash, verify, showCode: unreachable, outbox, undos };
      const out = run(d, me, name, args, env);
      if (out.signOut) d.sessions = d.sessions.filter(s => s.user !== out.signOut || name === 'password' && s.id === digest(token));
      if (out.login) {
        fresh = secret();
        d.sessions = d.sessions.filter(s => Date.now() - s.at < SESSION_DAYS * 24 * HOUR);
        d.sessions.push({ id: digest(fresh), user: out.login, at: Date.now() });
      }
      return out;
    });
    undos.delete(result.spent); delete result.spent;
    if (name === 'login') forget(`login:${ip}:${String(args.email).trim().toLowerCase().slice(0, 120)}`);
    for (const m of outbox) {
      if (m.reset) { send(m); continue; } // not waited for: the time taken would show whether the account exists
      const sent = await send(m);
      if (sent === undefined) continue;
      const mail = await change(d => { const p = d.pending.find(p => p.id === m.pending); if (p?.mail) p.mail.state = sent ? 'sent' : 'failed'; return p?.mail; });
      if (result.waiting && mail) result.waiting.mail.state = mail.state;
      result.mailed = sent;
    }
    delete result.signOut;
    return { result, state: state(fresh ? result.login : userOf(token)), ...(fresh && { token: fresh }) };
  }

  /* ---------- Web requests ---------- */
  const origins = new Set((settings.SITE_ORIGINS || 'https://oduro-kk1.github.io').split(',').map(s => s.trim()));
  const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css' };
  function body(req, max) {
    return new Promise((ok, no) => {
      const parts = []; let size = 0;
      req.on('data', c => { size += c.length; if (size > max) { no(Object.assign(new Error('That is too large to send. Use a smaller photo.'), { plain: true, status: 413 })); req.destroy(); } else parts.push(c); });
      req.on('end', () => { try { const v = JSON.parse(Buffer.concat(parts).toString() || '{}'); ok(v && typeof v === 'object' && !Array.isArray(v) ? v : {}); } catch { no(Object.assign(new Error('That request could not be read.'), { plain: true })); } });
      req.on('error', no);
    });
  }
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'), origin = req.headers.origin;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (origin && origins.has(origin)) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
    const json = (code, v) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(v)); };
    try {
      if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Max-Age': '86400' }); return res.end(); }
      const token = /^Bearer ([\w-]{20,100})$/.exec(req.headers.authorization || '')?.[1], ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
      if (url.pathname === '/api/health') return json(200, { ok: true });
      if (url.pathname === '/api/state' && req.method === 'GET') {
        const me = userOf(token);
        if (token && !me) return json(401, { error: 'Please log in again.' });
        const s = state(me);
        return json(200, url.searchParams.get('tag') === s.tag ? { same: true } : s);
      }
      const photo = /^\/api\/photo\/([\w-]+)$/.exec(url.pathname)?.[1];
      if (photo && req.method === 'GET') {
        const data = await store.getPhoto(photo);
        if (!data) return json(404, { error: 'That photo is not here.' });
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin' }); return res.end(data);
      }
      const name = /^\/api\/do\/(\w+)$/.exec(url.pathname)?.[1];
      if (name && req.method === 'POST') return json(200, await act(name, await body(req, ['report', 'status'].includes(name) ? 3e6 : 5e4), token, ip));
      if (url.pathname.startsWith('/api/')) return json(404, { error: 'Not found.' });
      if (url.pathname === '/js/config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache' }); return res.end("'use strict';\nconst API = location.origin;\n"); }
      const file = url.pathname === '/' ? 'index.html' : /^\/((?:js|css)\/[\w-]+\.(?:js|css))$/.exec(url.pathname)?.[1];
      if (!file || !fs.existsSync(path.join(ROOT, file))) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()] + '; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(fs.readFileSync(path.join(ROOT, file)));
    } catch (e) {
      if (!e.plain) console.error(e);
      if (!res.headersSent) json(e.status || (e.auth ? 401 : e.denied ? 403 : e.plain ? 400 : 500), { error: e.plain ? e.message : 'Something went wrong on the CampusFix server. Try again.', field: e.field });
    }
  });
  return server;
}

module.exports = { createServer, mailer, rules };
if (require.main === module) (async () => {
  const settings = process.env;
  let store = storage.file;
  if (settings.DATABASE_URL) {
    const pool = new (require('pg').Pool)({ connectionString: settings.DATABASE_URL, max: 4 });
    pool.on('error', e => console.error('Database connection closed:', e.message)); // it sleeps when idle; the next request reconnects
    store = storage.postgres(pool);
  } else store = storage.file(settings.DATA_DIR || path.join(__dirname, 'data'));
  const port = settings.PORT || 5170;
  (await createServer({ store, settings })).listen(port, () => console.log(`CampusFix is running at http://localhost:${port}`));
})().catch(e => { console.error(e.message); process.exit(1); });
