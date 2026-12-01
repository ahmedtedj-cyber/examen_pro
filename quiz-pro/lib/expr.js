'use strict';
/* Évaluateur d'expressions arithmétiques sûr (aucun eval) : + - * / ^ ( ), variables, fonctions usuelles. */
const FN = {
  sqrt: Math.sqrt, abs: Math.abs, sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, ln: Math.log, log10: Math.log10,
  round: Math.round, floor: Math.floor, ceil: Math.ceil, rad: (x) => (x * Math.PI) / 180, deg: (x) => (x * 180) / Math.PI,
  min: Math.min, max: Math.max, pow: Math.pow, atan: Math.atan, asin: Math.asin, acos: Math.acos,
};
const CONST = { pi: Math.PI, e: Math.E, g: 9.81 };

function tokenize(src) {
  const out = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    let m;
    if ((m = /^(\d+([.,]\d+)?([eE][+-]?\d+)?|[.,]\d+)/.exec(src.slice(i)))) { out.push({ t: 'n', v: parseFloat(m[0].replace(',', '.')) }); i += m[0].length; continue; }
    if ((m = /^[A-Za-z_][A-Za-z_0-9]*/.exec(src.slice(i)))) { out.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
    if ('+-*/^(),×÷'.includes(c)) { out.push({ t: 'op', v: c === '×' ? '*' : c === '÷' ? '/' : c }); i++; continue; }
    throw new Error('Caractère inattendu « ' + c + ' » dans l’expression « ' + src + ' »');
  }
  return out;
}

function evaluate(src, vars = {}) {
  const tk = tokenize(String(src)); let p = 0;
  const peek = () => tk[p], eat = () => tk[p++];
  const isOp = (v) => peek() && peek().t === 'op' && peek().v === v;
  function expr() { let x = term(); while (isOp('+') || isOp('-')) { const o = eat().v; const y = term(); x = o === '+' ? x + y : x - y; } return x; }
  function term() { let x = unary(); while (isOp('*') || isOp('/')) { const o = eat().v; const y = unary(); x = o === '*' ? x * y : x / y; } return x; }
  function unary() { if (isOp('-')) { eat(); return -unary(); } if (isOp('+')) { eat(); return unary(); } return power(); }
  function power() { const b = atom(); if (isOp('^')) { eat(); return Math.pow(b, unary()); } return b; }
  function atom() {
    const t = eat();
    if (!t) throw new Error('Expression incomplète : « ' + src + ' »');
    if (t.t === 'n') return t.v;
    if (t.t === 'id') {
      if (isOp('(')) {
        eat(); const args = [];
        if (!isOp(')')) { args.push(expr()); while (isOp(',')) { eat(); args.push(expr()); } }
        if (!isOp(')')) throw new Error('Parenthèse fermante manquante dans « ' + src + ' »');
        eat();
        const f = FN[t.v.toLowerCase()];
        if (!f) throw new Error('Fonction inconnue : ' + t.v);
        return f(...args);
      }
      if (Object.prototype.hasOwnProperty.call(vars, t.v)) { const v = vars[t.v]; if (typeof v !== 'number') throw new Error('« ' + t.v + ' » n’est pas un nombre'); return v; }
      const c = CONST[t.v.toLowerCase()];
      if (c !== undefined) return c;
      throw new Error('Variable inconnue : ' + t.v);
    }
    if (t.v === '(') { const x = expr(); if (!isOp(')')) throw new Error('Parenthèse fermante manquante dans « ' + src + ' »'); eat(); return x; }
    throw new Error('Expression invalide : « ' + src + ' »');
  }
  const r = expr();
  if (p < tk.length) throw new Error('Expression invalide : « ' + src + ' »');
  if (!Number.isFinite(r)) throw new Error('Résultat non fini pour « ' + src + ' »');
  return r;
}

function fmtNum(x, decimals) {
  let s;
  if (decimals != null) s = x.toFixed(decimals);
  else { const r = Math.round(x * 1000) / 1000; s = String(Math.abs(r) < 1e-3 && r !== 0 ? x.toPrecision(3) : r); }
  return s.replace('.', ',');
}

/* Remplace {expr} ou {expr|d} (d = nombre de décimales) dans un texte. */
function render(text, vars) {
  return String(text ?? '').replace(/\{([^{}]+)\}/g, (_, inner) => {
    const [expr, dec] = inner.split('|');
    const key = expr.trim();
    if (Object.prototype.hasOwnProperty.call(vars, key) && typeof vars[key] !== 'number') return String(vars[key]);
    const d = dec !== undefined && /^\d+$/.test(dec.trim()) ? parseInt(dec.trim(), 10) : null;
    return fmtNum(evaluate(key, vars), d);
  });
}

/*
 * Variables : « m=2..8/1 ; k=10..40/5 ; c=rouge|bleu ; v=m*k »
 *   a..b/pas  tirage uniforme dans la plage (pas facultatif, 1 par défaut)
 *   x|y|z     tirage dans une liste
 *   autre     variable calculée à partir des précédentes
 */
function parseVars(spec) {
  const defs = [];
  String(spec || '').split(/[;\n]/).map((s) => s.trim()).filter(Boolean).forEach((part) => {
    const m = /^([A-Za-z_][A-Za-z_0-9]*)\s*=\s*(.+)$/.exec(part);
    if (!m) throw new Error('Variable mal écrite : « ' + part + ' »');
    const [, name, rhs] = m;
    let r;
    if ((r = /^(-?[\d.,]+)\s*\.\.\s*(-?[\d.,]+)(?:\s*\/\s*([\d.,]+))?$/.exec(rhs))) {
      const lo = parseFloat(r[1].replace(',', '.')), hi = parseFloat(r[2].replace(',', '.')), step = r[3] ? parseFloat(r[3].replace(',', '.')) : 1;
      if (!(hi >= lo) || !(step > 0)) throw new Error('Plage invalide pour ' + name);
      defs.push({ name, kind: 'range', lo, hi, step });
    } else if (rhs.includes('|')) {
      const items = rhs.split('|').map((s) => s.trim()).filter(Boolean);
      if (!items.length) throw new Error('Liste vide pour ' + name);
      defs.push({ name, kind: 'list', items: items.map((s) => (/^-?\d+([.,]\d+)?$/.test(s) ? parseFloat(s.replace(',', '.')) : s)) });
    } else defs.push({ name, kind: 'expr', expr: rhs });
  });
  return defs;
}
function rollVars(defs, rng) {
  const vars = {};
  for (const d of defs) {
    if (d.kind === 'range') { const n = Math.floor((d.hi - d.lo) / d.step + 1e-9); vars[d.name] = +(d.lo + rng.int(0, n) * d.step).toFixed(6); }
    else if (d.kind === 'list') vars[d.name] = rng.pick(d.items);
    else vars[d.name] = evaluate(d.expr, vars);
  }
  return vars;
}

module.exports = { evaluate, render, parseVars, rollVars };
