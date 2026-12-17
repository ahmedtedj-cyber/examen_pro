'use strict';
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'db.json');
const URL = process.env.DATABASE_URL; // défini : PostgreSQL ; absent : fichier local

const db = { users: {}, exams: {} };
const fill = (d) => { Object.assign(db.users, d.users || {}); Object.assign(db.exams, d.exams || {}); };
if (!URL) { try { fill(JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch { /* première exécution */ } }

let pool = null, ready = false;

/* À appeler avant de démarrer le serveur. En cas d'échec on s'arrête : démarrer à vide écraserait les données. */
async function init() {
  if (!URL) return;
  const { Pool } = require('pg');
  pool = new Pool({ connectionString: URL, max: 2, connectionTimeoutMillis: 15000 });
  pool.on('error', (e) => console.error('PostgreSQL :', e.message));
  await pool.query('CREATE TABLE IF NOT EXISTS app_state (id int PRIMARY KEY, data text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())');
  const { rows } = await pool.query('SELECT data FROM app_state WHERE id = 1');
  if (rows.length) fill(JSON.parse(rows[0].data));
  ready = true;
  console.log('Données chargées depuis PostgreSQL.');
}

function flushFile() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, FILE);
  } catch (e) { console.error('Sauvegarde impossible :', e.message); }
}

let queue = Promise.resolve(); // les écritures PostgreSQL se suivent, jamais en parallèle
function flush() {
  if (!URL) { flushFile(); return Promise.resolve(); }
  queue = queue.then(async () => {
    if (!ready) return;
    try {
      await pool.query(
        'INSERT INTO app_state (id, data) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()',
        [JSON.stringify(db)],
      );
    } catch (e) {
      console.error('Sauvegarde impossible :', e.message);
      persist(); // nouvelle tentative
    }
  });
  return queue;
}

let timer = null;
function persist() { if (!timer) timer = setTimeout(() => { timer = null; flush(); }, URL ? 1000 : 300); }

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), 8000).unref();
  // on n'écrit que s'il reste des changements : une ancienne instance ne doit pas écraser la nouvelle pendant un redéploiement
  if (timer) { clearTimeout(timer); timer = null; flush(); }
  await queue;
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

module.exports = { db, persist, flush, init, DATA_DIR };
