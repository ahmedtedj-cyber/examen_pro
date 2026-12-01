'use strict';
const crypto = require('crypto');
const { render, parseVars, rollVars } = require('./expr');
const { makeRng } = require('./rng');

const LETTERS = 'ABCDEFGH';
const MAX_OPTIONS = 8;

const cleanText = (s, max) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);

/* Question stockée : { id, title, text, options[], correct, duration, points, explain, variables } */
function normalize(q) {
  const options = (Array.isArray(q.options) ? q.options : []).map((o) => cleanText(o, 300)).filter((o) => o !== '');
  return {
    id: q.id || crypto.randomBytes(4).toString('hex'),
    title: cleanText(q.title, 80),
    text: cleanText(q.text, 2000),
    options,
    correct: Number.isInteger(q.correct) ? q.correct : -1,
    duration: Math.max(10, Math.min(parseInt(q.duration, 10) || 60, 1800)),
    points: Math.max(0.25, Math.min(Number(q.points) || 1, 100)),
    explain: cleanText(q.explain, 1000),
    variables: cleanText(q.variables, 600),
  };
}

/* Retourne la liste des problèmes (vide = question valide). Teste la génération avec plusieurs graines. */
function validate(q) {
  const errs = [];
  if (!q.text) errs.push('énoncé vide');
  if (q.options.length < 2) errs.push('au moins 2 choix sont nécessaires');
  if (q.options.length > MAX_OPTIONS) errs.push('maximum ' + MAX_OPTIONS + ' choix');
  if (!(q.correct >= 0 && q.correct < q.options.length)) errs.push('bonne réponse absente ou hors des choix');
  if (errs.length) return errs;
  try {
    const defs = parseVars(q.variables);
    for (let i = 0; i < 8; i++) {
      const vars = rollVars(defs, makeRng('check:' + i));
      render(q.text, vars);
      const opts = q.options.map((o) => render(o, vars));
      render(q.explain, vars);
      if (!defs.length && new Set(opts).size !== opts.length) { errs.push('deux choix identiques'); break; }
    }
  } catch (e) { errs.push(e.message); }
  return errs;
}

/* Transforme une question stockée en définition utilisable par le moteur (gen(rng) -> instance). */
function makeDef(q) {
  let defs = null;
  return {
    id: q.id,
    title: q.title || cleanText(q.text, 60),
    duration: q.duration,
    points: q.points,
    gen(rng) {
      defs = defs || parseVars(q.variables);
      const vars = rollVars(defs, rng);
      return {
        text: render(q.text, vars), svg: null,
        options: q.options.map((o) => render(o, vars)),
        correct: q.correct, explain: render(q.explain, vars),
      };
    },
  };
}

module.exports = { LETTERS, MAX_OPTIONS, normalize, validate, makeDef, cleanText };
