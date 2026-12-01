'use strict';
/*
 * Banque de questions.
 * Chaque question : { id, title, duration (secondes), gen(rng) }
 * gen(rng) renvoie { text, svg, options: [..], correct: index dans options, explain }
 *   - rng.next() -> [0,1[ ; rng.int(a,b) ; rng.pick(tableau) ; rng.shuffle(tableau)
 *   - Les valeurs numériques sont tirées par étudiant (graine) : deux voisins n'ont pas les mêmes données.
 *   - Le serveur mélange ensuite les options et choisit un "piège" parmi les mauvaises réponses.
 *   - Un schéma est une chaîne SVG avec width et height (voir les fonctions ci-dessous).
 */

const g = 9.81;
const n = (x, d = 2) => String(+x.toFixed(d)).replace('.', ',');
const COL = { ink: '#14232d', mu: '#5a6c78', t: '#0b7f86', a: '#b4650a', r: '#c2415b' };
const svgWrap = (w, h, inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Segoe UI, Arial, sans-serif" font-size="15">${inner}</svg>`;
const txt = (x, y, t, fill = COL.mu, extra = '') => `<text x="${x}" y="${y}" fill="${fill}" ${extra}>${t}</text>`;
const line = (x1, y1, x2, y2, stroke = COL.ink, w = 2, dash = '') =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const zig = (x1, y, x2, cnt = 10, a = 9) => {
  let d = `M${x1} ${y}`;
  for (let i = 1; i <= cnt; i++) d += ` L${(x1 + ((x2 - x1) * i) / (cnt + 1)).toFixed(1)} ${y + (i % 2 ? -a : a)}`;
  return `<path d="${d} L${x2} ${y}" fill="none" stroke="${COL.ink}" stroke-width="2"/>`;
};

/* ---------- schémas ---------- */
function pendulumSvg(label) {
  const px = 150, py = 26, L = 125, th = (28 * Math.PI) / 180;
  const bx = px + L * Math.sin(th), by = py + L * Math.cos(th);
  return svgWrap(300, 190,
    line(90, py, 210, py, COL.ink, 4) +
    line(px, py, px, py + L + 10, COL.mu, 1.5, '5 4') +
    line(px, py, bx, by, COL.ink, 2) +
    `<circle cx="${bx}" cy="${by}" r="12" fill="${COL.t}"/>` +
    `<path d="M${px} ${py + 55} A55 55 0 0 0 ${px + 55 * Math.sin(th)} ${py + 55 * Math.cos(th)}" fill="none" stroke="${COL.a}" stroke-width="2.5"/>` +
    txt(px + 8, py + 82, 'θ', COL.a) +
    (label ? txt((px + bx) / 2 + 10, (py + by) / 2, label, COL.ink) : '') +
    txt(bx + 16, by + 5, 'm', COL.ink));
}

function msdSvg({ k, m, alpha }) {
  let s = line(30, 25, 30, 165, COL.ink, 4) + line(30, 165, 300, 165, COL.ink, 2);
  s += zig(30, 70, 170) + txt(80, 48, k ? `k = ${k}` : 'k', COL.ink);
  if (alpha) {
    s += line(30, 120, 70, 120) + `<rect x="70" y="108" width="60" height="24" fill="none" stroke="${COL.ink}" stroke-width="2"/>` +
      line(100, 120, 170, 120) + line(100, 112, 100, 128, COL.ink, 3) + txt(60, 152, `α = ${alpha}`, COL.ink);
  }
  s += `<rect x="170" y="48" width="64" height="100" fill="none" stroke="${COL.t}" stroke-width="3"/>` + txt(180, 104, m ? `m = ${m}` : 'm', COL.ink);
  s += line(202, 38, 202, 165, COL.r, 1.5, '4 4') + txt(202, 182, 'x = 0', COL.r, 'text-anchor="middle"');
  s += line(202, 34, 250, 34, COL.ink, 2) + `<path d="M250 34 l-8 -4 M250 34 l-8 4" stroke="${COL.ink}" stroke-width="2"/>` + txt(256, 38, 'x', COL.r);
  return svgWrap(320, 195, s);
}

function wellSvg() {
  const pts = [[20, 60], [90, 160], [180, 70], [270, 170], [370, 50]];
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], mx = (x0 + x1) / 2;
    d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
  }
  const lab = (x, y, t, dy) => `<circle cx="${x}" cy="${y}" r="5" fill="${COL.a}"/>` + txt(x, y + dy, t, COL.ink, 'text-anchor="middle" font-weight="700"');
  return svgWrap(400, 220,
    line(12, 205, 392, 205, COL.mu, 1.5) + line(12, 205, 12, 14, COL.mu, 1.5) +
    txt(385, 198, 'x', COL.mu) + txt(22, 26, 'U(x)', COL.mu) +
    `<path d="${d}" fill="none" stroke="${COL.t}" stroke-width="3"/>` +
    lab(90, 160, 'A', 24) + lab(180, 70, 'B', -12) + lab(270, 170, 'C', 24) + lab(320, 110, 'D', -12));
}

function resSvg(z) {
  const A = (r) => 1 / Math.sqrt((1 - r * r) ** 2 + (2 * z * r) ** 2);
  const peak = z < Math.SQRT1_2 ? 1 / (2 * z * Math.sqrt(1 - z * z)) : 1, ym = Math.max(1.5, peak * 1.15);
  const X = (r) => 50 + (r / 2) * 310, Y = (v) => 190 - (v / ym) * 165;
  let d = '';
  for (let i = 0; i <= 200; i++) d += (i ? ' L' : 'M') + X(i / 100).toFixed(1) + ' ' + Y(A(i / 100)).toFixed(1);
  let s = line(50, 190, 360, 190, COL.mu, 1.5) + line(50, 190, 50, 14, COL.mu, 1.5);
  [0, 0.5, 1, 1.5, 2].forEach((r) => { s += line(X(r), 190, X(r), 195, COL.mu, 1.5) + txt(X(r), 211, n(r, 1), COL.mu, 'text-anchor="middle"'); });
  s += line(50, Y(1), 360, Y(1), COL.mu, 1, '4 4') + txt(44, Y(1) + 5, '1', COL.mu, 'text-anchor="end"');
  s += `<path d="${d}" fill="none" stroke="${COL.t}" stroke-width="3"/>`;
  s += txt(52, 14, 'X / (F₀/k)', COL.ink) + txt(360, 228, 'Ω / ω₀', COL.mu, 'text-anchor="end"') + txt(300, 40, `ζ = ${n(z)}`, COL.a, 'font-weight="700"');
  return svgWrap(380, 235, s);
}

function decaySvg(x1, x2, Ta) {
  const dl = Math.log(x1 / x2) / Ta, w = (2 * Math.PI) / Ta, tmax = 2.3 * Ta;
  const X = (t) => 50 + (t / tmax) * 320, Y = (v) => 110 - (v / x1) * 75;
  let d = '';
  for (let i = 0; i <= 300; i++) { const t = (i / 300) * tmax; d += (i ? ' L' : 'M') + X(t).toFixed(1) + ' ' + Y(x1 * Math.exp(-dl * t) * Math.cos(w * t)).toFixed(1); }
  return svgWrap(400, 215,
    line(50, 110, 385, 110, COL.mu, 1.5) + line(50, 20, 50, 200, COL.mu, 1.5) +
    `<path d="${d}" fill="none" stroke="${COL.t}" stroke-width="2.5"/>` +
    `<circle cx="${X(0)}" cy="${Y(x1)}" r="5" fill="${COL.a}"/><circle cx="${X(Ta)}" cy="${Y(x2)}" r="5" fill="${COL.a}"/>` +
    line(X(0), Y(x1), X(Ta), Y(x1), COL.a, 1, '4 4') + line(X(Ta), Y(x1), X(Ta), 110, COL.a, 1, '4 4') +
    txt(X(0) + 8, Y(x1) - 8, `x₁ = ${n(x1, 1)} cm`, COL.ink) + txt(X(Ta) + 8, Y(x2) - 8, `x₂ = ${n(x2, 1)} cm`, COL.ink) +
    line(X(0), 128, X(Ta), 128, COL.r, 1.5) + txt((X(0) + X(Ta)) / 2, 148, `T_a = ${n(Ta)} s`, COL.r, 'text-anchor="middle"') +
    txt(385, 126, 't', COL.mu, 'text-anchor="end"') + txt(30, 14, 'x(t)', COL.mu));
}

function bandSvg(Q) {
  const V = (r) => 1 / Math.sqrt(1 + Q * Q * (1 / r - r) ** 2);
  const X = (r) => 50 + ((r - 0.5) / 1) * 310, Y = (v) => 190 - v * 160;
  const sq = Math.sqrt(1 + 1 / (4 * Q * Q)), r1 = sq - 1 / (2 * Q), r2 = sq + 1 / (2 * Q);
  let d = '';
  for (let i = 0; i <= 300; i++) { const r = 0.5 + i / 300; d += (i ? ' L' : 'M') + X(r).toFixed(1) + ' ' + Y(V(r)).toFixed(1); }
  return svgWrap(380, 230,
    line(50, 190, 360, 190, COL.mu, 1.5) + line(50, 190, 50, 20, COL.mu, 1.5) +
    line(50, Y(Math.SQRT1_2), 360, Y(Math.SQRT1_2), COL.mu, 1, '4 4') + txt(44, Y(Math.SQRT1_2) + 5, '1/√2', COL.mu, 'text-anchor="end"') +
    `<path d="${d}" fill="none" stroke="${COL.t}" stroke-width="3"/>` +
    `<circle cx="${X(r1)}" cy="${Y(Math.SQRT1_2)}" r="5" fill="${COL.a}"/><circle cx="${X(r2)}" cy="${Y(Math.SQRT1_2)}" r="5" fill="${COL.a}"/>` +
    line(X(r1), Y(Math.SQRT1_2), X(r1), 190, COL.a, 1, '4 4') + line(X(r2), Y(Math.SQRT1_2), X(r2), 190, COL.a, 1, '4 4') +
    txt(X(r1), 210, 'Ω₁', COL.a, 'text-anchor="middle"') + txt(X(r2), 210, 'Ω₂', COL.a, 'text-anchor="middle"') +
    txt(X(1), 210, 'ω₀', COL.ink, 'text-anchor="middle"') + txt(52, 16, 'V / V_max', COL.ink));
}

/* ---------- questions ---------- */
module.exports = [
  {
    id: 'pendule-periode', title: 'Pendule simple : période', duration: 60,
    gen(r) {
      const L = r.pick([0.4, 0.6, 0.8, 1.2, 1.5, 2, 2.5]);
      const T = 2 * Math.PI * Math.sqrt(L / g);
      return {
        text: `Un pendule simple de longueur L = ${n(L)} m oscille avec de petits angles (g = 9,81 m/s²). Quelle est sa période T ?`,
        svg: pendulumSvg(`L = ${n(L)} m`),
        options: [`${n(T)} s`, `${n(2 * Math.PI * Math.sqrt(g / L))} s`, `${n(T / 2)} s`, `${n(T * Math.SQRT2)} s`],
        correct: 0, explain: `T = 2π√(L/g) = ${n(T)} s`,
      };
    },
  },
  {
    id: 'equilibre-stable', title: 'Équilibres stables sur la courbe U(x)', duration: 45,
    gen() {
      return {
        text: 'La courbe représente l’énergie potentielle U(x) d’une particule. Quels points correspondent à des positions d’équilibre stable ?',
        svg: wellSvg(),
        options: ['A et C', 'B seulement', 'A, B et C', 'B et D'],
        correct: 0, explain: 'Équilibre : U′ = 0 (A, B, C). Stable : U″ > 0, donc les minima A et C. D n’est pas un équilibre.',
      };
    },
  },
  {
    id: 'ressort-pulsation', title: 'Masse-ressort : pulsation propre', duration: 60,
    gen(r) {
      const m = r.pick([0.2, 0.5, 1, 2]), k = r.pick([50, 80, 125, 200, 320]);
      const w = Math.sqrt(k / m);
      return {
        text: `Une masse m = ${n(m)} kg est fixée à un ressort de raideur k = ${n(k)} N/m. Quelle est la pulsation propre ω₀ des oscillations libres non amorties ?`,
        svg: msdSvg({ k: `${n(k)} N/m`, m: `${n(m)} kg` }),
        options: [`${n(w)} rad/s`, `${n(k / m)} rad/s`, `${n(Math.sqrt(k * m))} rad/s`, `${n(w / 2)} rad/s`],
        correct: 0, explain: `ω₀ = √(k/m) = ${n(w)} rad/s`,
      };
    },
  },
  {
    id: 'amorti-regime', title: 'Régime d’un oscillateur amorti', duration: 75,
    gen(r) {
      const m = r.pick([1, 2, 4]), w = r.pick([3, 4, 5, 6]), k = m * w * w, ac = 2 * m * w;
      const type = r.int(0, 2);
      const alpha = type === 0 ? ac * 0.4 : type === 1 ? ac : ac * 1.6;
      return {
        text: `Un système masse-ressort-amortisseur a pour paramètres m = ${n(m)} kg, k = ${n(k)} N/m et α = ${n(alpha, 1)} N·s/m. Quel est le régime du mouvement libre ?`,
        svg: msdSvg({ k: `${n(k)} N/m`, m: `${n(m)} kg`, alpha: `${n(alpha, 1)} N·s/m` }),
        options: ['Pseudo-périodique (oscillations amorties)', 'Critique', 'Apériodique (retour sans oscillation)', 'Harmonique (sans amortissement)'],
        correct: type, explain: `α_c = 2√(km) = ${n(ac, 1)} N·s/m ; α ${type === 0 ? '<' : type === 1 ? '=' : '>'} α_c`,
      };
    },
  },
  {
    id: 'decrement-delta', title: 'Décrément logarithmique : facteur d’amortissement', duration: 90,
    gen(r) {
      const x1 = r.pick([4, 5, 6, 8]), x2 = x1 * r.pick([0.8, 0.7, 0.6, 0.5]), Ta = r.pick([0.4, 0.5, 0.8, 1]);
      const Dc = Math.log(x1 / x2), delta = Dc / Ta;
      return {
        text: `Deux maxima successifs d’un mouvement pseudo-périodique, séparés d’une pseudo-période T_a = ${n(Ta)} s, valent x₁ = ${n(x1, 1)} cm et x₂ = ${n(x2, 1)} cm. Quel est le facteur d’amortissement δ ?`,
        svg: decaySvg(x1, x2, Ta),
        options: [`${n(delta)} s⁻¹`, `${n(Dc * Ta)} s⁻¹`, `${n((x1 - x2) / (x1 * Ta))} s⁻¹`, `${n(x1 / (x2 * Ta))} s⁻¹`],
        correct: 0, explain: `D_c = ln(x₁/x₂) = ${n(Dc, 3)} = δ·T_a, donc δ = ${n(delta)} s⁻¹`,
      };
    },
  },
  {
    id: 'resonance-amplitude', title: 'Pulsation de résonance d’amplitude', duration: 75,
    gen(r) {
      const w0 = r.pick([10, 20, 30, 50]), z = r.pick([0.1, 0.15, 0.2, 0.25, 0.3, 0.4]);
      const wr = w0 * Math.sqrt(1 - 2 * z * z);
      return {
        text: `Un oscillateur forcé a pour pulsation propre ω₀ = ${n(w0)} rad/s et pour taux d’amortissement ζ = ${n(z)}. La courbe donne l’amplitude en fonction de Ω/ω₀. Quelle est la pulsation de résonance d’amplitude Ω_r ?`,
        svg: resSvg(z),
        options: [`${n(wr)} rad/s`, `${n(w0)} rad/s`, `${n(w0 * Math.sqrt(1 - z * z))} rad/s`, `${n(w0 * Math.sqrt(1 - 4 * z * z))} rad/s`],
        correct: 0, explain: `Ω_r = ω₀√(1 − 2ζ²) = ${n(wr)} rad/s`,
      };
    },
  },
  {
    id: 'lagrange-pendule', title: 'Équation de Lagrange du pendule', duration: 75,
    gen() {
      return {
        text: 'Le lagrangien d’un pendule simple de masse m et de longueur L est ℒ = ½ m L² θ̇² − m g L (1 − cos θ). Que donne l’équation d’Euler-Lagrange pour la coordonnée θ ?',
        svg: pendulumSvg(''),
        options: ['θ̈ + (g/L) sin θ = 0', 'θ̈ + (g/L) cos θ = 0', 'θ̈ − (g/L) sin θ = 0', 'θ̈ + (L/g) sin θ = 0'],
        correct: 0, explain: 'd/dt(∂ℒ/∂θ̇) = mL²θ̈ et ∂ℒ/∂θ = −mgL sin θ, donc mL²θ̈ + mgL sin θ = 0.',
      };
    },
  },
  {
    id: 'bande-passante', title: 'Bande passante à la résonance de vitesse', duration: 75,
    gen(r) {
      const Q = r.pick([5, 8, 10, 20, 25, 40]), w0 = r.pick([100, 200, 500, 1000]);
      const bw = w0 / Q;
      return {
        text: `Un oscillateur forcé a pour pulsation propre ω₀ = ${n(w0)} rad/s et pour facteur de qualité Q = ${n(Q)}. Les pulsations Ω₁ et Ω₂ correspondent à V = V_max/√2. Quelle est la bande passante Δω = Ω₂ − Ω₁ ?`,
        svg: bandSvg(Q),
        options: [`${n(bw)} rad/s`, `${n(2 * bw)} rad/s`, `${n(bw / 2)} rad/s`, `${n(w0 * Q)} rad/s`],
        correct: 0, explain: `Δω = 2δ = ω₀/Q = ${n(bw)} rad/s`,
      };
    },
  },
];
