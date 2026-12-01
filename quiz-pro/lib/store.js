'use strict';
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const FILE = path.join(DATA_DIR, 'db.json');

function load() {
  try {
    const d = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    return { users: d.users || {}, exams: d.exams || {} };
  } catch { return { users: {}, exams: {} }; }
}
const db = load();

let timer = null;
function flush() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, FILE);
  } catch (e) { console.error('Sauvegarde impossible :', e.message); }
}
function persist() { if (!timer) timer = setTimeout(() => { timer = null; flush(); }, 300); }
process.on('SIGTERM', () => { flush(); process.exit(0); });
process.on('SIGINT', () => { flush(); process.exit(0); });

module.exports = { db, persist, flush, DATA_DIR };
