/* Where the data is kept: PostgreSQL when DATABASE_URL is set, otherwise a file, which is enough for one computer.
   Both store each user, report and so on as one row, and only write the rows that changed.
   The version number stops two running copies of the server from overwriting each other. */
'use strict';
const fs = require('node:fs'), path = require('node:path');

const KINDS = ['users', 'reports', 'notifications', 'messages', 'pending', 'resets', 'sessions'];

function assemble(rows) {
  const db = Object.fromEntries(KINDS.map(k => [k, []]));
  for (const { kind, data } of rows) kind === 'meta' ? Object.assign(db, data) : db[kind]?.push(data);
  KINDS.forEach(k => db[k].sort((a, b) => (a.at || 0) - (b.at || 0)));
  return db.version === undefined ? null : db;
}
/* The rows that differ between two copies of the data. */
function changes(old, now) {
  const put = [], drop = [];
  for (const k of KINDS) {
    const was = new Map((old?.[k] || []).map(x => [x.id, JSON.stringify(x)]));
    for (const x of now[k]) { const s = JSON.stringify(x); if (was.get(x.id) !== s) put.push([k, x.id, s]); was.delete(x.id); }
    for (const id of was.keys()) drop.push([k, id]);
  }
  return { put, drop };
}

/* pool only needs connect() giving query() and release(), so tests can pass a stand-in. */
function postgres(pool) {
  const META = JSON.stringify;
  return {
    async load() {
      await pool.query('CREATE TABLE IF NOT EXISTS docs (kind text NOT NULL, id text NOT NULL, data json NOT NULL, PRIMARY KEY (kind, id))');
      await pool.query('CREATE TABLE IF NOT EXISTS photos (id text PRIMARY KEY, data bytea NOT NULL, at timestamptz NOT NULL DEFAULT now())');
      return assemble((await pool.query('SELECT kind, data FROM docs')).rows);
    },
    /* Returns false when another copy of the server saved first. */
    async commit(old, now) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const meta = META({ version: now.version, next: now.next, demo: now.demo });
        const ok = old ? await c.query("UPDATE docs SET data = $1 WHERE kind = 'meta' AND id = 'state' AND (data->>'version')::int = $2", [meta, old.version])
          : await c.query("INSERT INTO docs (kind, id, data) VALUES ('meta', 'state', $1) ON CONFLICT DO NOTHING", [meta]);
        if (!(ok.rowCount ?? ok.affectedRows)) { await c.query('ROLLBACK'); return false; }
        const { put, drop } = changes(old, now);
        for (const row of put) await c.query('INSERT INTO docs (kind, id, data) VALUES ($1, $2, $3) ON CONFLICT (kind, id) DO UPDATE SET data = EXCLUDED.data', row);
        for (const row of drop) await c.query('DELETE FROM docs WHERE kind = $1 AND id = $2', row);
        await c.query('COMMIT');
        return true;
      } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
      finally { c.release(); }
    },
    putPhoto: (id, data) => pool.query('INSERT INTO photos (id, data) VALUES ($1, $2)', [id, data]),
    getPhoto: async id => { const r = (await pool.query('SELECT data FROM photos WHERE id = $1', [id])).rows[0]; return r ? Buffer.from(r.data) : null; },
  };
}

/* On Windows another program, such as antivirus, can hold a file for a moment. Try for about a second before giving up. */
async function swap(from, to) {
  for (let i = 0; ; i++) {
    try { return fs.renameSync(from, to); }
    catch (e) { if (i >= 20 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; }
    await new Promise(r => setTimeout(r, 50));
  }
}

function file(dir) {
  const at = path.join(dir, 'db.json'), photos = path.join(dir, 'photos');
  fs.mkdirSync(photos, { recursive: true });
  return {
    async load() { return fs.existsSync(at) ? JSON.parse(fs.readFileSync(at, 'utf8')) : null; },
    async commit(old, now) { fs.writeFileSync(at + '.new', JSON.stringify(now)); await swap(at + '.new', at); return true; },
    async putPhoto(id, data) { fs.writeFileSync(path.join(photos, id), data); },
    async getPhoto(id) { const p = path.join(photos, id); return /^[\w-]+$/.test(id) && fs.existsSync(p) ? fs.readFileSync(p) : null; },
  };
}

module.exports = { postgres, file, KINDS };
