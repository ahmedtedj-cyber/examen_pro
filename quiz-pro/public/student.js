'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const SECTIONS = ['code', 'register', 'waiting', 'ready', 'question', 'done', 'ended'];
  const SLUG = ((location.pathname.match(/^\/e\/([A-Za-z0-9]+)/) || [])[1] || '').toUpperCase();
  const KEY = 'quiz-token-' + SLUG;
  const LETTERS = 'ABCDEFGH';
  let token = null, me = null, phase = null, skew = 0, curQ = null, selected = null;
  let pollTimer = null, tickTimer = null, submitting = false, inExam = false;

  try { token = localStorage.getItem(KEY); } catch {}

  /* ---------- langue de l'interface (réglée par l'enseignant) ---------- */
  let LANG = 'fr', TIMER = false;
  const EN = {
    'Rejoindre un examen': 'Join an exam', 'Code de l’examen (donné par l’enseignant)': 'Exam code (given by your teacher)', 'Continuer': 'Continue',
    'Inscription': 'Registration', 'Nom et prénom': 'Full name', 'Adresse e-mail': 'Email address', 'Code d’accès (donné par l’enseignant)': 'Access code (given by your teacher)',
    'Règles de l’épreuve': 'Exam rules', 'Les questions sont à choix multiples, une seule réponse juste.': 'Multiple-choice questions, exactly one correct answer.',
    'Le temps est limité par question : une question non validée à temps est comptée fausse.': 'Time is limited per question: a question not submitted in time counts as wrong.',
    'Aucun retour en arrière une fois la réponse validée.': 'No going back once an answer is submitted.',
    'L’usage d’une IA, d’un autre appareil ou d’une aide extérieure est interdit.': 'Using AI, another device or outside help is forbidden.',
    'Quitter la page, copier, imprimer ou sortir du plein écran est enregistré et visible par l’enseignant.': 'Leaving the page, copying, printing or exiting full screen is logged and visible to the teacher.',
    'Je m’engage à répondre seul(e), sans IA ni aide extérieure, et j’accepte que mon nom et mon e-mail soient enregistrés pour cette épreuve.': 'I commit to answering alone, without AI or outside help, and I accept that my name and email are recorded for this exam.',
    'S’inscrire': 'Register', 'En attente du lancement': 'Waiting for the start',
    'Vous êtes inscrit(e). Gardez cette page ouverte : les questions apparaîtront dès que l’enseignant lancera l’épreuve.': 'You are registered. Keep this page open: questions will appear as soon as the teacher starts the exam.',
    'L’épreuve est lancée': 'The exam has started',
    'Quand vous cliquez sur « Je suis prêt(e) », la page passe en plein écran et la première question s’affiche immédiatement.': 'When you click “I’m ready”, the page goes full screen and the first question appears immediately.',
    'Je suis prêt(e), commencer': 'I’m ready, start', 'Valider la réponse': 'Submit answer', 'Choisissez une lettre puis validez.': 'Choose a letter, then submit.',
    'Épreuve terminée': 'Exam finished', 'Vos réponses ont été enregistrées. Vous pouvez fermer cette page.': 'Your answers have been recorded. You can close this page.',
    'Épreuve surveillée · Examen en cours : l’usage d’un assistant IA ou de toute aide extérieure est interdit. Votre activité est enregistrée.': 'Monitored exam in progress: using an AI assistant or any outside help is forbidden. Your activity is recorded.',
    'Épreuve clôturée': 'Exam closed', 'L’enseignant a clôturé l’épreuve. Vos réponses déjà validées sont enregistrées.': 'The teacher has closed the exam. Your submitted answers are saved.',
  };
  const ERR_EN = {
    name_short: 'Name too short.', email_invalid: 'Invalid email address.', agree_required: 'You must accept the rules.', code_wrong: 'Wrong access code.',
    email_taken: 'This email is already registered. Ask your teacher to allow you to reconnect.', reg_closed: 'Registration is closed.',
    no_exam: 'Exam not found. Check the code given by your teacher.', not_started: 'The exam has not started yet.',
  };
  const orig = new Map();
  function translate() {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!orig.has(n)) orig.set(n, n.nodeValue);
      const fr = orig.get(n), key = fr.trim();
      if (LANG === 'en' && EN[key]) n.nodeValue = fr.replace(key, EN[key]); else n.nodeValue = fr;
    }
    document.documentElement.lang = LANG;
    $('r-timer').hidden = !TIMER;
  }
  function setMeta(info) { if (info.lang) LANG = info.lang; TIMER = !!info.timer; translate(); }
  const errMsg = (e) => (LANG === 'en' && e.code && ERR_EN[e.code]) || e.message;

  function show(name) {
    SECTIONS.forEach((s) => { $('s-' + s).hidden = s !== name; });
    phase = name;
  }

  async function api(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['x-token'] = token;
    const r = await fetch('/api/e/' + SLUG + path, { ...opts, headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
    let j = {};
    try { j = await r.json(); } catch {}
    if (!r.ok) { const e = new Error(j.error || 'Erreur ' + r.status); e.status = r.status; e.code = j.code; throw e; }
    return j;
  }

  /* ---------- saisie du code d'examen ---------- */
  $('examform').addEventListener('submit', (e) => {
    e.preventDefault();
    const c = $('examcode').value.trim().replace(/[^A-Za-z0-9]/g, '');
    if (c) location.href = '/e/' + encodeURIComponent(c.toUpperCase());
  });

  /* ---------- inscription ---------- */
  async function init() {
    if (!SLUG) { show('code'); return; }
    try {
      const info = await api('/info');
      setMeta(info);
      $('title').textContent = info.title;
      document.title = info.title;
      $('codebox').hidden = !info.codeRequired;
      $('code').required = !!info.codeRequired;
    } catch (err) {
      if (err.status === 404) { show('code'); $('examerr').textContent = errMsg(err); return; }
    }
    if (token) { poll(); } else { show('register'); }
  }

  $('regform').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('regerr').textContent = '';
    $('regbtn').disabled = true;
    try {
      const r = await api('/register', { method: 'POST', body: {
        name: $('name').value, email: $('email').value, code: $('code').value, agree: $('agree').checked } });
      token = r.token;
      try { localStorage.setItem(KEY, token); } catch {}
      poll();
    } catch (err) { $('regerr').textContent = errMsg(err); }
    $('regbtn').disabled = false;
  });

  /* ---------- scrutation de l'état ---------- */
  async function poll() {
    clearTimeout(pollTimer);
    let delay = 2000;
    try {
      const s = await api('/state');
      skew = s.serverNow - Date.now();
      setMeta(s);
      me = s.me;
      $('title').textContent = s.title;
      $('who').hidden = false;
      $('who').textContent = s.me.name + ' · ' + s.me.email;
      buildWatermark();
      apply(s);
      if (s.phase === 'question') delay = 4000;
      if (s.phase === 'done' || s.phase === 'ended') delay = 0;
    } catch (err) {
      if (err.status === 401) {
        token = null;
        try { localStorage.removeItem(KEY); } catch {}
        show('register');
        delay = 0;
      }
    }
    if (delay) pollTimer = setTimeout(poll, delay);
  }

  function apply(s) {
    inExam = s.phase === 'question';
    if (s.phase === 'waiting') {
      show('waiting');
      $('wcount').textContent = s.registered + ' participant(s) inscrit(s).';
    } else if (s.phase === 'ready') {
      show('ready');
    } else if (s.phase === 'question') {
      const q = s.question;
      if (!curQ || curQ.pos !== q.pos) { selected = null; submitting = false; startQuestion(q); }
      else curQ.deadline = q.deadline;
      show('question');
    } else if (s.phase === 'done') {
      stopTick(); show('done');
      $('score').textContent = s.result ? (LANG === 'en' ? 'Score: ' : 'Score : ') + s.result.score + ' / ' + s.result.total : '';
      $('note').textContent = s.result ? (LANG === 'en' ? 'Final grade: ' : 'Note finale : ') + String(s.result.note20).replace('.', LANG === 'en' ? '.' : ',') + ' / 20' : '';
      exitFs();
    } else if (s.phase === 'ended') {
      stopTick(); show('ended'); exitFs();
    }
  }

  /* ---------- commencer ---------- */
  $('beginbtn').addEventListener('click', async () => {
    $('beginerr').textContent = '';
    try { if (document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen(); } catch {}
    try { await api('/begin', { method: 'POST', body: {} }); poll(); }
    catch (err) { $('beginerr').textContent = errMsg(err); }
  });
  function exitFs() { try { if (document.fullscreenElement) document.exitFullscreen(); } catch {} }

  /* ---------- question dessinée dans un canvas ---------- */
  const FONT = '"Segoe UI", Arial, sans-serif';
  const imgCache = {};

  function startQuestion(q) {
    curQ = { ...q, img: null, drawn: false };
    $('qn').textContent = (LANG === 'en' ? 'Question ' : 'Question ') + q.n + ' / ' + q.total;
    $('tm').hidden = !TIMER; $('bar').hidden = !TIMER;
    $('trap').textContent = q.trapText || '';
    const box = $('choices');
    box.innerHTML = '';
    q.options.forEach((_, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = LETTERS[i];
      b.setAttribute('aria-pressed', 'false');
      b.addEventListener('click', () => choose(i));
      box.appendChild(b);
    });
    $('submitbtn').disabled = true;
    $('qerr').textContent = '';
    if (q.svg) {
      const im = new Image();
      im.onload = () => { curQ.img = im; drawQuestion(); };
      im.onerror = () => drawQuestion();
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(q.svg);
    }
    drawQuestion();
    startTick();
  }

  function choose(i) {
    if (submitting) return;
    selected = i;
    [...$('choices').children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
    $('submitbtn').disabled = false;
  }

  function wrap(ctx, text, maxW) {
    const lines = [];
    String(text).split('\n').forEach((para) => {
      const words = para.split(' ');
      let line = '';
      words.forEach((w) => {
        const t = line ? line + ' ' + w : w;
        if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
      });
      lines.push(line);
    });
    return lines;
  }

  function drawQuestion() {
    if (!curQ) return;
    const cv = $('qcanvas'), q = curQ;
    const cssW = Math.min(760, $('qwrap').clientWidth || 760);
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
    const pad = 20, inner = cssW - pad * 2;
    const m = cv.getContext('2d');
    m.font = `18px ${FONT}`;
    const tLines = wrap(m, q.text, inner);
    const lh = 26;
    let imgW = 0, imgH = 0;
    if (q.img) {
      const nw = q.img.naturalWidth || q.img.width || 400, nh = q.img.naturalHeight || q.img.height || 250;
      const sc = Math.min(1, inner / nw, 360 / nh);
      imgW = nw * sc; imgH = nh * sc;
    }
    const oLines = q.options.map((o, i) => wrap(m, LETTERS[i] + ')  ' + o, inner - 10));
    const oH = oLines.reduce((s, l) => s + l.length * lh + 8, 0);
    const band = q.hidden && q.hidden.lines && q.hidden.lines.length ? 44 : 0; // bandes réservées au texte caché (haut et bas)
    const H = band + pad + tLines.length * lh + (imgH ? imgH + 20 : 0) + 16 + oH + pad - 8 + band;
    const NOTICE = 30; // bandeau visible en haut de l'image : l'interdiction de l'IA fait partie de la capture
    const HT = H + NOTICE * 2;
    cv.width = Math.round(cssW * dpr); cv.height = Math.round(HT * dpr);
    cv.style.aspectRatio = cssW + ' / ' + HT;
    const ctx = cv.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cssW, HT);
    const NOTICE_TXT = LANG === 'en' ? 'MONITORED EXAM IN PROGRESS: using AI is forbidden.' : 'ÉPREUVE SURVEILLÉE · EXAMEN EN COURS : usage de l’IA interdit.';
    const TILE_TXT = LANG === 'en' ? 'Confidential document – Exam · AI use forbidden' : 'Document confidentiel – Examen · Interdiction d’utiliser l’IA';
    ctx.textBaseline = 'alphabetic';
    [0, HT - NOTICE].forEach((by) => { // bandeaux visibles en haut et en bas de l'image
      ctx.fillStyle = '#fff6dc'; ctx.fillRect(0, by, cssW, NOTICE);
      ctx.fillStyle = '#5c3d00'; ctx.font = `bold 13px ${FONT}`;
      ctx.fillText(NOTICE_TXT, 10, by + 20);
    });
    ctx.save(); ctx.translate(0, NOTICE);
    drawHidden(ctx, cssW, H, q.hidden, band);
    ctx.textBaseline = 'alphabetic';
    let y = pad + band;
    ctx.fillStyle = '#1d2330'; ctx.font = `18px ${FONT}`;
    tLines.forEach((l) => { y += lh; ctx.fillText(l, pad, y - 7); });
    if (imgH) { y += 10; ctx.drawImage(q.img, pad + (inner - imgW) / 2, y, imgW, imgH); y += imgH + 10; }
    y += 16;
    ctx.strokeStyle = '#d9d6cc'; ctx.beginPath(); ctx.moveTo(pad, y - 12); ctx.lineTo(cssW - pad, y - 12); ctx.stroke();
    ctx.fillStyle = '#1d2330';
    oLines.forEach((ls) => { ls.forEach((l, k) => { y += lh; ctx.fillText(k ? '     ' + l : l, pad + 4, y - 7); }); y += 8; });
    ctx.restore();
    drawNoticeTiles(ctx, cssW, HT, TILE_TXT);
    drawWatermark(ctx, cssW, HT);
  }

  // Rappel visible répété en diagonale sur toute l'image : un recadrage en conserve toujours une partie lisible
  function drawNoticeTiles(ctx, w, h, txt) {
    ctx.save();
    ctx.globalAlpha = 0.13; ctx.fillStyle = '#7a4a00'; ctx.font = `bold 12px ${FONT}`;
    ctx.rotate(-Math.PI / 14);
    const tw = ctx.measureText(txt).width + 40;
    for (let yy = -20; yy < h + w * 0.3; yy += 54) for (let xx = -((yy / 54) % 2) * (tw / 2) - 20; xx < w + 40; xx += tw) ctx.fillText(txt, xx, yy);
    ctx.restore();
  }

  // Texte caché destiné aux IA : dessiné DANS l'image, derrière la question, très peu contrasté.
  // Une capture d'écran envoyée à un assistant le contient ; un humain le voit à peine.
  function drawHidden(ctx, w, h, hid, band) {
    if (!hid || !hid.lines || !hid.lines.length) return;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,' + hid.alpha + ')';
    ctx.font = '12px ' + FONT;
    const rows = [];
    hid.lines.forEach((t) => wrap(ctx, t, w - 16).forEach((r) => rows.push(r)));
    let i = 0;
    const next = () => rows[i++ % rows.length];
    // bandes propres (rien d'autre dessus) : texte net pour une IA, au-dessus et en dessous de la question
    for (let k = 0; k < 2; k++) ctx.fillText(next(), 8, 17 + k * 17);
    for (let k = 0; k < 2; k++) ctx.fillText(next(), 8, h - band + 17 + k * 17);
    // et quelques lignes à travers la question : un recadrage de la capture ne suffit plus à les retirer
    for (let y = band + 24; y < h - band - 6; y += 46) ctx.fillText(next(), 8, y);
    ctx.restore();
  }

  function stamp() {
    const d = new Date(Date.now() + skew);
    return (me ? me.name + ' · ' + me.email : '') + ' · ' + d.toLocaleTimeString(LANG === 'en' ? 'en-GB' : 'fr-FR');
  }
  // Filigrane incrusté dans les pixels de la question (impossible à retirer d'une capture)
  function drawWatermark(ctx, w, h) {
    ctx.save();
    ctx.globalAlpha = 0.06; ctx.fillStyle = '#000'; ctx.font = `13px ${FONT}`;
    ctx.rotate(-Math.PI / 8);
    const t = stamp();
    for (let yy = -h; yy < h + w; yy += 70) for (let xx = -w; xx < w * 1.4; xx += ctx.measureText(t).width + 50) ctx.fillText(t, xx + ((yy / 70) % 2) * 90, yy);
    ctx.restore();
  }
  // Filigrane de page (visible sur toute capture d'écran)
  function buildWatermark() {
    if (!me) return;
    const t = (me.name + ' · ' + me.email).replace(/[<>&"]/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="150"><text x="10" y="90" transform="rotate(-20 180 75)" font-family="Arial" font-size="14" fill="rgba(128,128,128,0.16)">${t}</text></svg>`;
    $('wm').style.backgroundImage = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
  }

  /* ---------- minuteur ---------- */
  function startTick() { stopTick(); tickTimer = setInterval(tick, 250); tick(); }
  function stopTick() { clearInterval(tickTimer); tickTimer = null; }
  let lastWm = 0;
  function tick() {
    if (!curQ || phase !== 'question') return;
    if (!TIMER || curQ.deadline == null) { if (Date.now() - lastWm > 5000) { lastWm = Date.now(); drawQuestion(); } return; }
    const now = Date.now() + skew;
    const left = Math.max(0, curQ.deadline - now);
    const s = Math.ceil(left / 1000);
    $('tm').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    const low = left < 10000;
    $('tm').classList.toggle('low', low);
    $('bar').classList.toggle('low', low);
    $('bar').firstElementChild.style.width = (100 * left / curQ.durationMs) + '%';
    if (Date.now() - lastWm > 5000) { lastWm = Date.now(); drawQuestion(); }
    if (left <= 0 && !submitting) submit(true);
  }

  /* ---------- envoi de la réponse ---------- */
  $('submitbtn').addEventListener('click', () => submit(false));
  async function submit() {
    if (submitting || !curQ) return;
    submitting = true;
    $('submitbtn').disabled = true;
    const pos = curQ.pos;
    try {
      await api('/answer', { method: 'POST', body: { pos, choice: selected } });
    } catch (err) {
      if (err.status !== 409) { $('qerr').textContent = 'Réseau : nouvelle tentative…'; submitting = false; setTimeout(() => { if (curQ && curQ.pos === pos) tick(); }, 1500); return; }
    }
    curQ = null;
    poll();
  }

  /* ---------- journalisation des comportements suspects ---------- */
  function ev(type, ms) {
    if (!token || !inExam) return;
    fetch('/api/e/' + SLUG + '/event', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'x-token': token },
      body: JSON.stringify({ type, pos: curQ ? curQ.pos : null, ms: ms || 0 }) }).catch(() => {});
  }
  let awayAt = null;
  function leave() { if (inExam && awayAt == null) { awayAt = Date.now(); ev('leave'); } }
  function back() { if (awayAt != null) { const ms = Date.now() - awayAt; awayAt = null; ev('return', ms); } }
  document.addEventListener('visibilitychange', () => (document.hidden ? leave() : back()));
  window.addEventListener('blur', leave);
  window.addEventListener('focus', back);
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) ev('fsexit'); });
  window.addEventListener('beforeprint', () => ev('print'));
  ['copy', 'cut', 'paste'].forEach((t) => document.addEventListener(t, (e) => { if (inExam) { e.preventDefault(); ev(t); } }));
  document.addEventListener('contextmenu', (e) => { if (inExam) { e.preventDefault(); ev('contextmenu'); } });
  document.addEventListener('selectstart', (e) => { if (inExam && e.target.closest && e.target.closest('#qwrap')) e.preventDefault(); });
  document.addEventListener('dragstart', (e) => { if (inExam) e.preventDefault(); });
  document.addEventListener('keydown', (e) => {
    if (!inExam) return;
    const k = e.key.toLowerCase();
    if (e.key === 'PrintScreen') { try { navigator.clipboard.writeText(' '); } catch {} ev('shot'); }
    else if ((e.ctrlKey || e.metaKey) && ['p', 's', 'u', 'c', 'a', 'f'].includes(k)) { e.preventDefault(); ev('key'); }
    else if (e.key === 'F12' || ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c'].includes(k))) { e.preventDefault(); ev('key'); }
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && 'abcd'.includes(k) && k.length === 1 && curQ && k.charCodeAt(0) - 97 < curQ.options.length) choose(k.charCodeAt(0) - 97);
  });
  window.addEventListener('resize', () => { if (curQ) drawQuestion(); });

  init();
})();
