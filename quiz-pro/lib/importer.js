'use strict';
/* Import d'un sujet + corrigé depuis un fichier CSV ou Excel (.xlsx). Une ligne = une question. */
const { LETTERS, normalize, validate } = require('./questions');

const TEMPLATE_HEAD = ['Question', 'A', 'B', 'C', 'D', 'Bonne réponse', 'Durée (s)', 'Points', 'Explication', 'Variables'];
const TEMPLATE_ROWS = [
  ['Quelle est la capitale de la France ?', 'Lyon', 'Paris', 'Marseille', 'Lille', 'B', 30, 1, 'Paris est la capitale depuis le Xe siècle.', ''],
  ['Un ressort de raideur k = {k} N/m porte une masse m = {m} kg. Quelle est la pulsation propre ω0 (rad/s) ?', '{sqrt(k/m)|2}', '{sqrt(m/k)|2}', '{k*m|2}', '{k/m|2}', 'A', 90, 2, 'ω0 = √(k/m)', 'm=1..5/0.5; k=20..80/10'],
];

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const ALIASES = {
  text: ['question', 'enonce', 'sujet', 'intitule', 'texte'],
  correct: ['bonne reponse', 'reponse', 'corrige', 'correct', 'bonne', 'solution', 'reponse correcte'],
  duration: ['duree s', 'duree', 'temps', 'temps s', 'secondes'],
  points: ['points', 'bareme', 'note', 'point'],
  explain: ['explication', 'commentaire', 'justification', 'correction'],
  variables: ['variables', 'variable', 'parametres'],
  title: ['titre', 'theme', 'chapitre', 'competence'],
};
const OPT_KEYS = Array.from({ length: 8 }, (_, i) => [LETTERS[i].toLowerCase(), 'choix ' + LETTERS[i].toLowerCase(), 'option ' + LETTERS[i].toLowerCase(), 'reponse ' + LETTERS[i].toLowerCase(), 'proposition ' + LETTERS[i].toLowerCase(), 'choix ' + (i + 1), 'option ' + (i + 1)]);

function parseCsv(text) {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const counts = { ';': (first.match(/;/g) || []).length, ',': (first.match(/,/g) || []).length, '\t': (first.match(/\t/g) || []).length };
  const delim = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

async function readRows(filename, buf) {
  const ext = (String(filename).match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase();
  if (ext === 'xlsx') {
    const { readSheet } = require('read-excel-file/node');
    const data = await readSheet(buf);
    return data.map((r) => r.map((c) => (c == null ? '' : c instanceof Date ? c.toISOString() : String(c))));
  }
  if (ext === 'csv' || ext === 'txt' || ext === 'tsv') return parseCsv(buf.toString('utf8'));
  throw new Error('Format non pris en charge. Utilisez un fichier .xlsx ou .csv (modèle téléchargeable).');
}

function mapHeader(head) {
  const idx = {}, opts = [];
  head.forEach((h, i) => {
    const k = norm(h);
    for (const [field, al] of Object.entries(ALIASES)) if (al.includes(k) && idx[field] == null) idx[field] = i;
    OPT_KEYS.forEach((al, o) => { if (al.includes(k) && opts[o] == null) opts[o] = i; });
  });
  return { idx, opts };
}

function parseCorrect(raw, options) {
  const s = String(raw ?? '').trim();
  if (!s) return -1;
  const letter = /^([A-Ha-h])[).\s]*$/.exec(s);
  if (letter) return letter[1].toUpperCase().charCodeAt(0) - 65;
  // un chiffre seul : d'abord la valeur d'un choix identique (choix numériques), sinon le rang du choix (1 = A)
  const byText = options.findIndex((o) => o !== '' && norm(o) === norm(s));
  if (byText >= 0) return byText;
  const num = /^(\d)$/.exec(s);
  if (num) return parseInt(num[1], 10) - 1;
  return -1;
}

async function importQuestions(filename, buf) {
  const rows = (await readRows(filename, buf)).filter((r) => r.some((c) => String(c).trim() !== ''));
  if (rows.length < 2) throw new Error('Le fichier est vide : il faut une ligne d’en-tête puis une ligne par question.');
  const { idx, opts } = mapHeader(rows[0]);
  if (idx.text == null) throw new Error('Colonne « Question » introuvable. Utilisez le modèle téléchargeable.');
  const present = opts.filter((i) => i != null);
  if (present.length < 2) throw new Error('Colonnes de choix introuvables (A, B, C, D…). Utilisez le modèle téléchargeable.');
  if (idx.correct == null) throw new Error('Colonne « Bonne réponse » introuvable. Utilisez le modèle téléchargeable.');
  const questions = [], errors = [];
  rows.slice(1).forEach((r, k) => {
    const line = k + 2;
    const get = (i) => (i == null ? '' : String(r[i] ?? '').trim());
    const options = opts.map((i) => get(i)).filter((o) => o !== '');
    const raw = {
      text: get(idx.text), options, title: get(idx.title), explain: get(idx.explain), variables: get(idx.variables),
      duration: parseInt(get(idx.duration), 10) || 60, points: parseFloat(get(idx.points).replace(',', '.')) || 1,
    };
    // la lettre de la bonne réponse se rapporte aux colonnes d'origine (A, B, C…), on garde donc leur rang
    const cols = opts.map((i) => get(i));
    const rawCorrect = parseCorrect(get(idx.correct), cols);
    let correct = -1;
    if (rawCorrect >= 0 && cols[rawCorrect] !== '') correct = cols.slice(0, rawCorrect).filter((o) => o !== '').length;
    const q = normalize({ ...raw, correct });
    const problems = validate(q);
    if (problems.length) errors.push({ line, text: raw.text.slice(0, 70), problems });
    else questions.push(q);
  });
  return { questions, errors, total: rows.length - 1 };
}

function templateCsv() {
  const esc = (v) => { v = String(v ?? ''); return /[";\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return '\uFEFF' + [TEMPLATE_HEAD, ...TEMPLATE_ROWS].map((r) => r.map(esc).join(';')).join('\r\n');
}

async function templateXlsx() {
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Questions');
  ws.columns = [{ width: 60 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 14 }, { width: 11 }, { width: 10 }, { width: 40 }, { width: 28 }];
  ws.addRow(TEMPLATE_HEAD);
  TEMPLATE_ROWS.forEach((r) => ws.addRow(r));
  const h = ws.getRow(1);
  h.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  h.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
  ws.getCell('F1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC00000' } };
  ws.getCell('H1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC00000' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  for (let r = 2; r <= 200; r++) {
    ws.getCell('F' + r).dataValidation = { type: 'list', allowBlank: true, formulae: ['"A,B,C,D,E,F"'] };
    ws.getCell('A' + r).alignment = { wrapText: true, vertical: 'top' };
  }
  const gd = wb.addWorksheet('Mode d’emploi');
  gd.columns = [{ width: 110 }];
  [
    'MODE D’EMPLOI : une ligne = une question. Remplissez la feuille « Questions », puis importez-la dans l’application (onglet Questions).',
    '',
    'Question : l’énoncé.',
    'A, B, C, D (jusqu’à H) : les choix proposés. Laissez vide ceux qui ne servent pas (minimum 2 choix).',
    'Bonne réponse (CORRIGÉ TYPE) : la lettre du bon choix (A, B, C…). C’est ce qui sert à la correction automatique.',
    'Durée (s) : temps conseillé pour la question (utilisé seulement si le minuteur est activé).',
    'Points (BARÈME) : points accordés si la réponse est juste (ex. 1, 2, 0,5). Vide = 1 point.',
    'Explication : facultatif, texte de correction pour vous (jamais montré à l’étudiant pendant l’épreuve).',
    'Variables : facultatif. Permet des valeurs différentes pour chaque étudiant, ex. « m=1..5/0.5; k=20..80/10 » puis {k} ou {sqrt(k/m)|2} dans les textes.',
    '',
    'CORRECTION AUTOMATIQUE : chaque réponse est comparée à la « Bonne réponse » ; une réponse juste rapporte les points de la colonne « Points », une réponse fausse ou absente 0.',
    'NOTE FINALE : Note /20 = (total des points obtenus ÷ total des points possibles) × 20. Elle est la dernière colonne de l’export Excel.',
    'Exemple : 6 questions à 1 point, 4 réussies → 4/6 → 13,33 /20.',
  ].forEach((t) => gd.addRow([t]));
  gd.getRow(1).font = { bold: true };
  gd.getColumn(1).alignment = { wrapText: true, vertical: 'top' };
  return wb.xlsx.writeBuffer();
}

module.exports = { importQuestions, templateCsv, templateXlsx, parseCsv };
