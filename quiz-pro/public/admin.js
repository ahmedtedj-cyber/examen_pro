'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const L = 'ABCDEFGH';
  let token = null, me = null, pollTimer = null, X = null; // X = état de l'examen ouvert
  try { token = sessionStorage.getItem('quiz-auth'); } catch {}

  function el(tag, props, ...kids) {
    const e = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (k === 'class') e.className = v;
      else if (k === 'style') e.style.cssText = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null) e[k] = v;
    });
    kids.flat().forEach((c) => { if (c !== null && c !== undefined && c !== false) e.append(c); });
    return e;
  }
  async function api(path, opts = {}) {
    const r = await fetch('/api' + path, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', 'x-auth-token': token || '' },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    let j = {};
    try { j = await r.json(); } catch {}
    if (!r.ok) {
      if (r.status === 401 && token && !path.startsWith('/auth/login')) { signedOut(); }
      const e = new Error(j.error || 'Erreur ' + r.status); e.data = j; throw e;
    }
    return j;
  }
  const fmtT = (ms) => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const num = (x) => String(x).replace('.', ',');
  const pct = (p) => (p * 100 < 0.1 ? '< 0,1' : (p * 100).toFixed(1).replace('.', ',')) + ' %';
  const STATUS = { waiting: 'En attente', running: 'En cours', finished: 'Clôturé' };
  const PERM = { manage: 'gestion', view: 'lecture seule' };

  // bouton à confirmation en deux clics
  function arm(btn, label, armedLabel, action) {
    let armed = false, t = null;
    btn.textContent = label;
    btn.addEventListener('click', async () => {
      if (!armed) { armed = true; btn.textContent = armedLabel; t = setTimeout(() => { armed = false; btn.textContent = label; }, 4000); return; }
      clearTimeout(t); armed = false; btn.textContent = label;
      await action();
    });
    return btn;
  }
  function toast(node, msg, ok = true) { node.textContent = msg; node.className = ok ? 'muted' : 'err'; setTimeout(() => { node.textContent = ''; }, 4000); }
  function download(url, name) {
    return fetch(url, { headers: { 'x-auth-token': token || '' } }).then((r) => r.blob()).then((b) => {
      const a = el('a', { href: URL.createObjectURL(b), download: name }); document.body.append(a); a.click(); a.remove();
    });
  }

  /* ================= authentification ================= */
  let setupMode = false;
  function signedOut() {
    token = null; me = null; clearInterval(pollTimer);
    try { sessionStorage.removeItem('quiz-auth'); } catch {}
    $('topbar').hidden = true; $('view').replaceChildren();
    showAuth();
  }
  let signupMode = false;
  async function showAuth() {
    let st = { setupNeeded: false };
    try { st = await (await fetch('/api/auth/status')).json(); } catch {}
    setupMode = st.setupNeeded;
    if (setupMode) signupMode = false;
    $('auth').hidden = false;
    const named = setupMode || signupMode;
    $('authtitle').textContent = setupMode ? 'Première configuration' : signupMode ? 'Demander un compte enseignant' : 'Connexion';
    $('authnote').textContent = setupMode ? 'Créez le compte administrateur. Il confirmera ensuite les comptes des enseignants.' : signupMode ? 'Votre demande sera examinée par l’administrateur. Vous pourrez vous connecter dès qu’il l’aura confirmée.' : '';
    $('namebox').hidden = !named;
    $('aname').required = named;
    $('apw').autocomplete = named ? 'new-password' : 'current-password';
    $('authbtn').textContent = setupMode ? 'Créer le compte administrateur' : signupMode ? 'Envoyer la demande' : 'Connexion';
    $('authswitch').hidden = setupMode;
    $('authswitch').textContent = signupMode ? '← Retour à la connexion' : 'Vous êtes enseignant ? Demander un compte';
  }
  $('authswitch').addEventListener('click', (e) => { e.preventDefault(); signupMode = !signupMode; $('autherr').textContent = ''; showAuth(); });
  $('authform').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('autherr').textContent = '';
    try {
      const body = { email: $('aemail').value, password: $('apw').value };
      if (setupMode || signupMode) body.name = $('aname').value;
      if (signupMode) {
        await api('/auth/signup', { method: 'POST', body });
        $('apw').value = ''; signupMode = false; await showAuth();
        $('authnote').textContent = 'Demande envoyée. L’administrateur doit la confirmer avant votre première connexion.';
        return;
      }
      const r = await api(setupMode ? '/auth/setup' : '/auth/login', { method: 'POST', body });
      token = r.token; me = r.user;
      try { sessionStorage.setItem('quiz-auth', token); } catch {}
      $('apw').value = '';
      enter();
    } catch (err) { $('autherr').textContent = err.message; }
  });

  function enter() {
    $('auth').hidden = true; $('topbar').hidden = false;
    $('whoami').textContent = me.name + ' · ' + me.roleLabel;
    $('navusers').hidden = me.role !== 'admin';
    route();
  }
  $('navhome').onclick = () => { location.hash = '#/'; };
  $('navusers').onclick = () => { location.hash = '#/users'; };
  $('navout').onclick = async () => { try { await api('/auth/logout', { method: 'POST', body: {} }); } catch {} signedOut(); };
  $('navpw').onclick = () => {
    const cur = el('input', { type: 'password', autocomplete: 'current-password' }), nw = el('input', { type: 'password', autocomplete: 'new-password' });
    const msg = el('p', { class: 'muted' });
    openDialog('Changer mon mot de passe', [
      el('label', { textContent: 'Mot de passe actuel' }), cur, el('label', { textContent: 'Nouveau mot de passe (8 caractères minimum)' }), nw, msg,
      el('button', { class: 'primary', textContent: 'Enregistrer', onclick: async () => {
        try { await api('/auth/password', { method: 'POST', body: { current: cur.value, new: nw.value } }); toast(msg, 'Mot de passe modifié.'); cur.value = nw.value = ''; }
        catch (e) { toast(msg, e.message, false); }
      } }),
    ]);
  };
  function openDialog(title, nodes) { $('dtitle').textContent = title; $('dbody').replaceChildren(...nodes); if (!$('dlg').open) $('dlg').showModal(); }
  $('dclose').onclick = () => $('dlg').close();

  /* ================= routage ================= */
  window.addEventListener('hashchange', () => { if (me) route(); });
  function route() {
    clearInterval(pollTimer); X = null;
    const h = location.hash || '#/';
    let m;
    if (h === '#/users' && me.role === 'admin') usersView();
    else if ((m = /^#\/exam\/([a-f0-9]+)/.exec(h))) examView(m[1]);
    else homeView();
  }

  /* ================= liste des examens ================= */
  async function homeView() {
    const view = $('view');
    view.replaceChildren(el('p', { class: 'muted', textContent: 'Chargement…' }));
    let list;
    try { list = (await api('/exams')).exams; } catch (e) { view.replaceChildren(el('p', { class: 'err', textContent: e.message })); return; }
    const title = el('input', { type: 'text', maxLength: 120, placeholder: 'Titre du nouvel examen', style: 'max-width:340px' });
    const builtin = el('input', { type: 'checkbox' });
    const msg = el('span', { class: 'err' });
    const create = el('button', { class: 'primary', textContent: 'Créer l’examen', onclick: async () => {
      try { const r = await api('/exams', { method: 'POST', body: { title: title.value, builtin: builtin.checked } }); location.hash = '#/exam/' + r.id; }
      catch (e) { msg.textContent = e.message; }
    } });
    view.replaceChildren(
      el('h2', { textContent: 'Mes examens' }),
      el('div', { class: 'card' },
        el('div', { class: 'row' }, title, create, msg),
        el('label', { class: 'check', style: 'margin-bottom:0' }, builtin, el('span', { textContent: 'Partir de la banque d’exemple intégrée (Vibrations et ondes) au lieu d’importer mes propres questions' }))),
      list.length ? el('div', { class: 'examlist' }, list.map((ex) => el('div', { class: 'examitem' },
        el('div', { class: 'grow' }, el('strong', { textContent: ex.title }),
          el('span', { class: 'muted', textContent: ex.questions + ' question(s) · ' + ex.participants + ' inscrit(s)' + (ex.mine ? '' : ' · par ' + ex.owner) + (ex.perm === 'view' ? ' · lecture seule' : '') })),
        el('span', { class: 'code', textContent: ex.slug }),
        el('span', { class: 'pill', textContent: STATUS[ex.status] }),
        el('button', { class: 'primary', textContent: 'Ouvrir', onclick: () => { location.hash = '#/exam/' + ex.id; } })))) : el('p', { class: 'muted', textContent: 'Aucun examen pour le moment.' }));
  }

  /* ================= vue d'un examen ================= */
  async function examView(id) {
    X = { id, tab: 'suivi', data: null, sortKey: 'name', sortDir: 1, filter: '' };
    $('view').replaceChildren(el('p', { class: 'muted', textContent: 'Chargement…' }));
    try { X.data = await api('/exams/' + id); } catch (e) { $('view').replaceChildren(el('p', { class: 'err', textContent: e.message }), el('button', { textContent: 'Retour', onclick: () => { location.hash = '#/'; } })); return; }
    shell();
    pollTimer = setInterval(async () => {
      if (!X || X.id !== id || $('dlg').open) return;
      try { X.data = await api('/exams/' + id); } catch { return; }
      const sig = headSig();
      if (sig !== X.headSig) renderHead(); // ne pas reconstruire l'en-tête à chaque sondage : cela effaçait la sélection du code
      if (X.tab === 'suivi') renderSuivi();
    }, 2000);
  }
  const canManage = () => X.data.perm === 'manage';

  function shell() {
    $('view').replaceChildren(
      el('p', {}, el('button', { textContent: '← Mes examens', onclick: () => { location.hash = '#/'; } })),
      el('div', { id: 'head' }),
      el('div', { class: 'tabs', role: 'tablist', id: 'tabs' }),
      el('div', { id: 'tabbody' }));
    renderHead(); renderTabs(); renderTab();
  }
  function renderTabs() {
    const T = [['suivi', 'Suivi'], ['questions', 'Questions'], ['params', 'Paramètres'], ['share', 'Partage']];
    $('tabs').replaceChildren(...T.map(([k, l]) => el('button', { textContent: l, role: 'tab', 'aria-selected': String(X.tab === k), onclick: () => { X.tab = k; renderTabs(); renderTab(); } })));
  }
  function renderTab() { ({ suivi: renderSuivi, questions: renderQuestions, params: renderParams, share: renderShare })[X.tab](); }

  function headSig() { const e = X.data.exam; return [e.title, e.status, e.startedAt, e.slug, X.data.perm].join('|'); }
  function renderHead() {
    const d = X.data, ex = d.exam, url = location.origin + '/e/' + ex.slug;
    X.headSig = headSig();
    const start = arm(el('button', { class: 'primary big', hidden: !(canManage() && ex.status === 'waiting') }), '▶ Lancer l’épreuve', 'Confirmer le lancement', async () => { try { await api('/exams/' + ex.id + '/start', { method: 'POST', body: {} }); X.data = await api('/exams/' + ex.id); renderHead(); } catch (e) { alert(e.message); } });
    const fin = arm(el('button', { class: 'danger big', hidden: !(canManage() && ex.status === 'running') }), '■ Clôturer l’épreuve', 'Confirmer la clôture', async () => { try { await api('/exams/' + ex.id + '/finish', { method: 'POST', body: {} }); X.data = await api('/exams/' + ex.id); renderHead(); } catch (e) { alert(e.message); } });
    $('head').replaceChildren(el('div', { class: 'card' },
      el('div', { class: 'row' },
        el('div', {}, el('h2', { style: 'margin:0', textContent: ex.title }),
          el('span', { class: 'pill', textContent: STATUS[ex.status] }), ' ',
          el('span', { class: 'muted', textContent: ex.status === 'running' ? 'depuis ' + new Date(ex.startedAt).toLocaleTimeString('fr-FR') : (canManage() ? '' : 'accès en lecture seule') })),
        el('span', { class: 'spacer' }), start, fin),
      el('p', { class: 'muted', style: 'margin-bottom:0' }, 'Lien étudiants : ', el('code', { textContent: url }), ' ',
        el('button', { textContent: 'Copier', onclick: (e) => { navigator.clipboard && navigator.clipboard.writeText(url); e.target.textContent = 'Copié'; setTimeout(() => { e.target.textContent = 'Copier'; }, 1500); } }),
        '  ·  code : ', el('span', { class: 'code', textContent: ex.slug }), ' ',
        el('button', { textContent: 'Copier le code', onclick: (e) => { navigator.clipboard && navigator.clipboard.writeText(ex.slug); e.target.textContent = 'Copié'; setTimeout(() => { e.target.textContent = 'Copier le code'; }, 1500); } }))));
  }

  /* ---------- onglet Suivi ---------- */
  function renderSuivi() {
    const d = X.data, body = $('tabbody');
    let box = $('suivi');
    if (!box) {
      box = el('div', { id: 'suivi' });
      const filter = el('input', { type: 'text', placeholder: 'Filtrer par nom ou e-mail', style: 'max-width:280px', oninput: (e) => { X.filter = e.target.value.trim().toLowerCase(); renderSuivi(); } });
      filter.value = X.filter;
      const COLS = [['name', 'Nom'], ['email', 'E-mail'], ['phase', 'Statut'], ['answered', 'Progression'], ['score', 'Score'], ['note20', 'Note /20'], ['totalMs', 'Durée'], ['blur', 'Sorties'], ['awaySec', 'Hors page'], ['other', 'Autres'], ['trapHits', 'Pièges / erreurs'], ['riskPts', 'Risque']];
      const head = el('tr', {}, COLS.map(([k, l]) => el('th', { textContent: l, onclick: () => { X.sortDir = X.sortKey === k ? -X.sortDir : 1; X.sortKey = k; renderSuivi(); } })), el('th'));
      const thead = el('thead', {}, head);
      box.append(el('div', { class: 'stats', id: 'stats' }), el('h2', { textContent: 'Participants' }),
        el('div', { class: 'row', style: 'margin-bottom:8px' }, filter, el('span', { class: 'spacer' }),
          el('button', { textContent: 'Exporter les résultats (Excel)', onclick: () => download('/api/exams/' + X.id + '/export.xlsx', 'resultats.xlsx') })),
        el('div', { class: 'tablewrap' }, el('table', { id: 'tbl' }, thead, el('tbody'))),
        el('p', { class: 'muted', textContent: 'La note est calculée automatiquement à partir du corrigé. Niveau de risque : indice basé sur les sorties de page, le temps hors page, les copier/coller et les pièges déclenchés. C’est un indice, pas une preuve.' }),
        el('h2', { textContent: 'Réussite par question' }),
        el('div', { class: 'tablewrap' }, el('table', { id: 'qstats' }, el('thead', {}, el('tr', {}, ['Question', 'Posée', 'Réussite'].map((t) => el('th', { textContent: t })))), el('tbody'))));
      body.replaceChildren(box);
    }
    const c = d.counts;
    $('stats').replaceChildren(...[['Inscrits', c.registered], ['En ligne', c.online], ['En cours', c.running], ['Terminés', c.done]].map(([l, v]) => el('div', { class: 'stat' }, el('b', { textContent: v }), l)));
    const rows = d.rows.filter((r) => !X.filter || (r.name + ' ' + r.email).toLowerCase().includes(X.filter))
      .sort((a, b) => { const x = a[X.sortKey], y = b[X.sortKey]; return (typeof x === 'string' ? x.localeCompare(y, 'fr') : x - y) * X.sortDir; });
    $('tbl').tBodies[0].replaceChildren(...rows.map((r) => el('tr', { class: 'r' + r.risk },
      el('td', { textContent: (r.online ? '● ' : '○ ') + r.name }), el('td', { textContent: r.email }), el('td', { textContent: r.phase }),
      el('td', { textContent: r.answered + '/' + r.total }), el('td', { textContent: num(r.score) + '/' + num(r.max) }), el('td', { textContent: num(r.note20) }),
      el('td', { textContent: fmtT(r.totalMs) }), el('td', { textContent: r.blur }), el('td', { textContent: r.awaySec + ' s' }), el('td', { textContent: r.other }),
      el('td', { textContent: r.trapHits + ' / ' + r.wrong, title: r.trapP == null ? '' : 'Probabilité de tomber autant de fois sur le piège par hasard : ' + pct(r.trapP) }), el('td', { textContent: ['faible', 'moyen', 'élevé'][r.risk] }),
      el('td', {}, el('button', { textContent: 'Détail', onclick: () => detail(r.id) })))));
    $('qstats').tBodies[0].replaceChildren(...d.stats.map((s) => el('tr', {}, el('td', { textContent: s.title }), el('td', { textContent: s.asked }),
      el('td', { textContent: s.asked ? Math.round((100 * s.correct) / s.asked) + ' %' : '—' }))));
  }

  const EVLABEL = { leave: 'Sortie de la page', return: 'Retour sur la page', copy: 'Copier (bloqué)', cut: 'Couper (bloqué)', paste: 'Coller (bloqué)', contextmenu: 'Clic droit (bloqué)', key: 'Raccourci clavier suspect', fsexit: 'Sortie du plein écran', print: 'Impression', shot: 'Capture d’écran (touche Impr. écran)', trap: 'Piège IA déclenché' };
  async function detail(pid) {
    let p;
    try { p = await api('/exams/' + X.id + '/participant/' + pid); } catch (e) { alert(e.message); return; }
    const msg = el('span', { class: 'muted' });
    openDialog(p.name + ' — ' + num(p.score) + '/' + num(p.max) + ' (' + num(p.note20) + '/20)', [
      el('p', { class: 'muted', textContent: p.email + ' · ' + p.phase + ' · sorties de page : ' + p.blur + ' · hors page : ' + p.awaySec + ' s · autres : ' + p.other + ' · pièges : ' + p.trapHits + ' sur ' + p.wrong + ' erreur(s)' + (p.trapP == null ? '' : ' (probabilité par hasard : ' + pct(p.trapP) + ')') + ' · IP ' + (p.ip || '?') }),
      canManage() ? el('div', { class: 'row' },
        el('button', { textContent: 'Autoriser la reconnexion', onclick: async () => { await api('/exams/' + X.id + '/participant/' + pid + '/resume', { method: 'POST', body: {} }); toast(msg, 'Reconnexion autorisée (une seule fois, même e-mail).'); } }),
        arm(el('button', { class: 'danger' }), 'Supprimer ce participant', 'Confirmer la suppression', async () => { await api('/exams/' + X.id + '/participant/' + pid, { method: 'DELETE' }); $('dlg').close(); X.data = await api('/exams/' + X.id); renderTab(); }),
        msg) : '',
      ...p.answers.map((a) => el('div', { class: 'ans ' + (a.ok ? 'ok' : 'ko') },
        el('strong', { textContent: 'Q' + a.n + ' · ' + a.title }), el('span', { class: 'tag', textContent: num(a.pts) + '/' + num(a.max) + ' pt' }),
        el('span', { class: 'tag', textContent: fmtT(a.ms) }), a.timedOut ? el('span', { class: 'tag', textContent: 'temps écoulé' }) : '', a.trap ? el('span', { class: 'tag', textContent: 'piège IA' }) : '',
        el('div', { textContent: a.text }),
        el('div', { class: 'muted', textContent: 'Réponse : ' + (a.chosen == null ? '—' : L[a.chosen] + ') ' + (a.options[a.chosen] || '')) + '   |   Juste : ' + L[a.correctIdx] + ') ' + (a.options[a.correctIdx] || '') }))),
      p.events.length ? el('details', {}, el('summary', { textContent: 'Journal (' + p.events.length + ' derniers événements)' }),
        el('pre', { textContent: p.events.map((e) => new Date(e.t).toLocaleTimeString('fr-FR') + '  Q' + (e.pos + 1) + '  ' + (EVLABEL[e.type] || e.type)).join('\n') })) : '',
    ]);
  }

  /* ---------- onglet Questions ---------- */
  async function renderQuestions() {
    const body = $('tabbody'), d = X.data;
    body.replaceChildren(el('p', { class: 'muted', textContent: 'Chargement…' }));
    let qd;
    try { qd = await api('/exams/' + X.id + '/questions'); } catch (e) { body.replaceChildren(el('p', { class: 'err', textContent: e.message })); return; }
    const editable = canManage() && d.exam.status === 'waiting' && !qd.builtin;
    const parts = [];
    if (qd.builtin) parts.push(el('p', { class: 'notice', textContent: 'Cet examen utilise la banque d’exemple intégrée (' + qd.questions.length + ' questions de physique avec schémas, valeurs aléatoires par étudiant). Elle n’est pas modifiable ici : créez un nouvel examen pour importer vos propres questions.' }));
    else if (canManage() && d.exam.status !== 'waiting') parts.push(el('p', { class: 'notice', textContent: 'Les questions sont verrouillées pendant et après l’épreuve. Pour les modifier, réinitialisez l’examen (Paramètres) ou dupliquez-le.' }));
    if (editable) parts.push(importCard(), el('div', { class: 'row', style: 'margin:12px 0' }, el('h2', { style: 'margin:0', textContent: qd.questions.length + ' question(s)' }), el('span', { class: 'spacer' }), el('button', { class: 'primary', textContent: '+ Ajouter une question', onclick: () => editQuestion(null) })));
    else parts.push(el('h2', { textContent: qd.questions.length + ' question(s)' }));
    const list = el('div', { class: 'card' });
    if (!qd.questions.length) list.append(el('p', { class: 'muted', textContent: 'Aucune question. Importez un fichier ou ajoutez-en une.' }));
    qd.questions.forEach((q, i) => list.append(el('div', { class: 'qrow' },
      el('strong', { textContent: (i + 1) + '.' }),
      el('div', { class: 'qt' }, el('div', { textContent: q.text || q.title }),
        qd.builtin ? el('span', { class: 'muted', textContent: q.duration + ' s' }) : el('span', { class: 'muted' }, q.options.map((o, k) => (k === q.correct ? '✔ ' : '') + L[k] + ') ' + o).join('   '), ' · ' + q.duration + ' s · ' + num(q.points) + ' pt' + (q.variables ? ' · variables' : ''))),
      editable ? el('div', { class: 'row' }, el('button', { textContent: 'Modifier', onclick: () => editQuestion(q) }),
        el('button', { class: 'danger', textContent: 'Supprimer', onclick: async () => { try { await api('/exams/' + X.id + '/questions/' + q.id, { method: 'DELETE' }); X.data = await api('/exams/' + X.id); renderQuestions(); } catch (e) { alert(e.message); } } })) : '')));
    parts.push(list);
    body.replaceChildren(...parts);
  }

  function importCard() {
    const file = el('input', { type: 'file', accept: '.xlsx,.csv,.txt' });
    const out = el('div'), mode = el('select', {}, el('option', { value: 'replace', textContent: 'Remplacer les questions actuelles' }), el('option', { value: 'append', textContent: 'Ajouter aux questions actuelles' }));
    let b64 = null, name = '';
    file.addEventListener('change', async () => {
      out.replaceChildren(); b64 = null;
      const f = file.files[0]; if (!f) return;
      if (f.size > 5 * 1024 * 1024) { out.replaceChildren(el('p', { class: 'err', textContent: 'Fichier trop volumineux (5 Mo maximum).' })); return; }
      name = f.name;
      const buf = new Uint8Array(await f.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      b64 = btoa(s);
      try {
        const r = await api('/exams/' + X.id + '/import', { method: 'POST', body: { filename: name, data: b64, dryRun: true } });
        out.replaceChildren(
          el('p', { class: r.count ? 'good' : 'bad', textContent: r.count + ' question(s) valide(s) sur ' + r.total + ' ligne(s).' }),
          r.errors.length ? el('div', { class: 'notice' }, el('strong', { textContent: 'À corriger dans le fichier (ces lignes seront ignorées) :' }), ...r.errors.map((e) => el('div', { textContent: 'Ligne ' + e.line + ' « ' + e.text + ' » : ' + e.problems.join(', ') }))) : '',
          r.count ? el('div', { class: 'row' }, mode, el('button', { class: 'primary', textContent: 'Importer ' + r.count + ' question(s)', onclick: async () => {
            try { await api('/exams/' + X.id + '/import', { method: 'POST', body: { filename: name, data: b64, mode: mode.value } }); X.data = await api('/exams/' + X.id); renderQuestions(); }
            catch (e) { out.append(el('p', { class: 'err', textContent: e.message })); }
          } })) : '');
      } catch (e) { out.replaceChildren(el('p', { class: 'err', textContent: e.message })); }
    });
    return el('div', { class: 'card' },
      el('h2', { style: 'margin-top:0', textContent: 'Importer le sujet et le corrigé' }),
      el('p', { class: 'muted', textContent: 'Fichier Excel (.xlsx) ou CSV : une ligne par question, avec les choix, la lettre de la bonne réponse (le corrigé type), le barème (points) et une explication facultative. La correction est automatique et la note /20 est calculée à la fin.' }),
      el('div', { class: 'row' }, file, el('button', { textContent: 'Télécharger le modèle', onclick: () => download('/api/template.xlsx', 'modele-sujet.xlsx') }), el('button', { textContent: 'Modèle CSV', onclick: () => download('/api/template.csv', 'modele-questions.csv') })), out,
      el('details', { style: 'margin-top:10px' }, el('summary', { textContent: 'Valeurs différentes pour chaque étudiant (facultatif)' }),
        el('p', { class: 'muted' }, 'Dans l’énoncé, les choix et l’explication, écrivez des variables entre accolades : ', el('code', { textContent: '{m}' }), ', ou un calcul : ', el('code', { textContent: '{sqrt(k/m)|2}' }), ' (2 décimales). Dans la colonne « Variables », définissez leurs plages : ', el('code', { textContent: 'm=1..5/0.5; k=20..80/10' }), ' (min..max/pas), une liste ', el('code', { textContent: 'c=rouge|bleu' }), ' ou un calcul ', el('code', { textContent: 'w=sqrt(k/m)' }), '. Chaque étudiant reçoit ses propres valeurs et le corrigé se recalcule tout seul. Fonctions : sqrt, sin, cos, tan, exp, ln, log10, abs, round, pow, min, max, rad, deg ; constantes : pi, e, g.')));
  }

  function editQuestion(q) {
    const isNew = !q;
    q = q || { text: '', options: ['', '', '', ''], correct: 0, duration: 60, points: 1, explain: '', variables: '', title: '' };
    const text = el('textarea', { value: q.text, maxLength: 2000, rows: 4 });
    let opts = q.options.slice(); let correct = q.correct;
    const optBox = el('div');
    const drawOpts = () => optBox.replaceChildren(...opts.map((o, i) => el('div', { class: 'opt' },
      el('input', { type: 'radio', name: 'correct', checked: i === correct, title: 'Bonne réponse', onchange: () => { correct = i; } }),
      el('strong', { textContent: L[i] }),
      el('input', { type: 'text', value: o, maxLength: 300, oninput: (e) => { opts[i] = e.target.value; } }),
      opts.length > 2 ? el('button', { textContent: '✕', title: 'Retirer', onclick: () => { opts.splice(i, 1); if (correct >= opts.length) correct = 0; else if (correct > i) correct--; drawOpts(); } }) : '')));
    drawOpts();
    const dur = el('input', { type: 'number', min: 10, max: 1800, value: q.duration }), pts = el('input', { type: 'number', min: 0.25, step: 0.25, value: q.points });
    const expl = el('input', { type: 'text', value: q.explain, maxLength: 1000 }), vars = el('input', { type: 'text', value: q.variables, maxLength: 600, placeholder: 'ex. m=1..5/0.5; k=20..80/10' });
    const title = el('input', { type: 'text', value: q.title, maxLength: 80, placeholder: 'Facultatif (sinon début de l’énoncé)' });
    const msg = el('p', { class: 'err' }), prev = el('div');
    const read = () => ({ text: text.value, options: opts, correct, duration: dur.value, points: pts.value, explain: expl.value, variables: vars.value, title: title.value });
    openDialog(isNew ? 'Nouvelle question' : 'Modifier la question', [
      el('label', { textContent: 'Énoncé' }), text,
      el('label', { textContent: 'Choix (cochez la bonne réponse)' }), optBox,
      el('button', { textContent: '+ Ajouter un choix', onclick: () => { if (opts.length < 8) { opts.push(''); drawOpts(); } } }),
      el('div', { class: 'row' }, el('div', {}, el('label', { textContent: 'Durée (secondes)' }), dur), el('div', {}, el('label', { textContent: 'Points' }), pts)),
      el('label', { textContent: 'Explication (facultatif)' }), expl,
      el('label', { textContent: 'Variables aléatoires (facultatif)' }), vars,
      el('label', { textContent: 'Titre court (facultatif)' }), title, msg,
      el('div', { class: 'row', style: 'margin-top:12px' },
        el('button', { textContent: 'Aperçu (3 tirages)', onclick: async () => {
          msg.textContent = '';
          try { const r = await api('/exams/' + X.id + '/preview', { method: 'POST', body: read() }); prev.replaceChildren(...r.samples.map((s) => el('div', { class: 'sample' }, el('div', { textContent: s.text }), el('div', { class: 'muted', textContent: s.options.map((o, i) => (i === s.correct ? '✔ ' : '') + L[i] + ') ' + o).join('   ') })))); }
          catch (e) { msg.textContent = e.message; }
        } }),
        el('button', { class: 'primary', textContent: 'Enregistrer', onclick: async () => {
          msg.textContent = '';
          try {
            await api('/exams/' + X.id + '/questions' + (isNew ? '' : '/' + q.id), { method: isNew ? 'POST' : 'PUT', body: read() });
            $('dlg').close(); X.data = await api('/exams/' + X.id); renderQuestions();
          } catch (e) { msg.textContent = e.message; }
        } })), prev]);
  }

  /* ---------- onglet Paramètres ---------- */
  function renderParams() {
    const d = X.data, s = d.settings, m = canManage();
    const f = {
      title: el('input', { type: 'text', maxLength: 120, value: d.exam.title, disabled: !m }),
      code: el('input', { type: 'text', maxLength: 40, value: s.accessCode, autocomplete: 'off', disabled: !m }),
      count: el('input', { type: 'number', min: 1, max: d.poolSize || undefined, value: s.count || '', placeholder: 'toutes', disabled: !m || d.exam.status !== 'waiting' }),
      reg: el('input', { type: 'checkbox', checked: s.registrationOpen, disabled: !m }), score: el('input', { type: 'checkbox', checked: s.showScore, disabled: !m }), trap: el('input', { type: 'checkbox', checked: s.trap, disabled: !m }),
      timer: el('input', { type: 'checkbox', checked: s.timer, disabled: !m }),
      imgtrap: el('input', { type: 'checkbox', checked: s.imageTrap !== false, disabled: !m }),
      imglevel: el('select', { disabled: !m }, [['low', 'Faible (très discret, peut disparaître sur une capture compressée)'], ['medium', 'Moyen (recommandé)'], ['high', 'Fort (légèrement visible à l’œil nu)']].map(([v, t]) => el('option', { value: v, textContent: t, selected: (s.imageLevel || 'medium') === v }))),
      lang: el('select', { disabled: !m }, el('option', { value: 'fr', textContent: 'Français', selected: s.lang !== 'en' }), el('option', { value: 'en', textContent: 'English', selected: s.lang === 'en' })),
    };
    const msg = el('span', { class: 'muted' });
    const card = el('div', { class: 'card' },
      el('label', { textContent: 'Titre de l’examen' }), f.title,
      el('label', { textContent: 'Code d’accès supplémentaire (vide = aucun)' }), f.code,
      el('label', { textContent: 'Nombre de questions par étudiant (' + d.poolSize + ' dans la banque ; vide = toutes, tirées dans un ordre aléatoire)' }), f.count,
      el('label', { class: 'check' }, f.reg, el('span', { textContent: 'Inscriptions ouvertes' })),
      el('label', { class: 'check' }, f.score, el('span', { textContent: 'Montrer le score à l’étudiant à la fin' })),
      el('label', { class: 'check' }, f.trap, el('span', { textContent: 'Activer le piège anti-IA (texte caché dans la page)' })),
      el('label', { class: 'check' }, f.imgtrap, el('span', { textContent: 'Texte caché dans l’image de la question (contre les captures d’écran envoyées à une IA)' })),
      el('label', { textContent: 'Intensité du texte caché dans l’image' }), f.imglevel,
      el('p', { class: 'muted', textContent: 'Le texte désigne une mauvaise réponse précise : si un étudiant la choisit plusieurs fois, la probabilité par hasard s’affiche dans le suivi. Un assistant IA peut l’ignorer ou le signaler : c’est un indice supplémentaire, pas une preuve.' }),
      el('label', { class: 'check' }, f.timer, el('span', { textContent: 'Activer le minuteur par question (désactivé : les étudiants prennent leur temps)' })),
      el('label', { textContent: 'Langue de l’interface étudiant' }), f.lang,
      m ? el('div', { class: 'row' }, el('button', { class: 'primary', textContent: 'Enregistrer', onclick: async () => {
        try { await api('/exams/' + X.id + '/settings', { method: 'POST', body: { title: f.title.value, accessCode: f.code.value, count: f.count.value, registrationOpen: f.reg.checked, showScore: f.score.checked, trap: f.trap.checked, imageTrap: f.imgtrap.checked, imageLevel: f.imglevel.value, timer: f.timer.checked, lang: f.lang.value } }); X.data = await api('/exams/' + X.id); renderHead(); toast(msg, 'Enregistré.'); }
        catch (e) { toast(msg, e.message, false); }
      } }), msg) : '');
    const parts = [card];
    if (m) {
      const m2 = el('p', { class: 'muted', style: 'margin-bottom:0' });
      parts.push(el('div', { class: 'card' },
        el('strong', { textContent: 'Actions sur l’examen' }),
        el('div', { class: 'row', style: 'margin-top:10px' },
          el('button', { textContent: 'Dupliquer (nouvelle session, mêmes questions)', onclick: async () => { try { const r = await api('/exams', { method: 'POST', body: { copyFrom: X.id } }); location.hash = '#/exam/' + r.id; } catch (e) { m2.textContent = e.message; } } }),
          el('span', { class: 'spacer' }),
          arm(el('button', { class: 'danger' }), 'Réinitialiser (efface les participants)', 'Cliquer encore pour effacer TOUS les participants', async () => { try { await api('/exams/' + X.id + '/reset', { method: 'POST', body: { confirm: 'RESET' } }); X.data = await api('/exams/' + X.id); renderHead(); m2.textContent = 'Examen réinitialisé : il est de nouveau en attente.'; } catch (e) { m2.textContent = e.message; } }),
          arm(el('button', { class: 'danger' }), 'Supprimer l’examen', 'Cliquer encore pour supprimer définitivement', async () => { try { await api('/exams/' + X.id, { method: 'DELETE' }); location.hash = '#/'; } catch (e) { m2.textContent = e.message; } })),
        m2, el('p', { class: 'muted', style: 'margin-bottom:0', textContent: 'Pensez à exporter les résultats (onglet Suivi) avant de réinitialiser ou de supprimer.' })));
    }
    $('tabbody').replaceChildren(...parts);
  }

  /* ---------- onglet Partage ---------- */
  async function renderShare() {
    const d = X.data, body = $('tabbody');
    const owner = d.exam.mine || me.role === 'admin';
    let dir = [];
    try { dir = (await api('/users/directory')).users; } catch {}
    const shared = new Set(d.sharedWith.map((u) => u.id));
    const boxes = dir.map((u) => { const cb = el('input', { type: 'checkbox', checked: shared.has(u.id), disabled: !owner }); cb.dataset.id = u.id; return el('label', { class: 'check', style: 'margin:.4rem 0' }, cb, el('span', {}, u.name, el('span', { class: 'muted', textContent: ' · ' + u.email })));; });
    const msg = el('span', { class: 'muted' });
    body.replaceChildren(el('div', { class: 'card' },
      el('p', { class: 'muted', textContent: 'Propriétaire : ' + d.exam.owner + '. Les collègues avec qui vous partagez peuvent consulter le suivi, les résultats et l’export, sans modifier l’examen. Pour les étudiants, partagez le lien « /e/CODE » affiché en haut de l’examen.' }),
      boxes.length ? boxes : el('p', { class: 'muted', textContent: 'Aucun autre compte actif. L’administrateur peut en créer dans « Utilisateurs ».' }),
      owner && boxes.length ? el('div', { class: 'row' }, el('button', { class: 'primary', textContent: 'Enregistrer le partage', onclick: async () => {
        const ids = [...body.querySelectorAll('input[type=checkbox]')].filter((c) => c.checked).map((c) => c.dataset.id);
        try { await api('/exams/' + X.id + '/share', { method: 'POST', body: { userIds: ids } }); X.data = await api('/exams/' + X.id); toast(msg, 'Partage enregistré.'); } catch (e) { toast(msg, e.message, false); }
      } }), msg) : ''));
  }

  /* ================= utilisateurs (administrateur) ================= */
  async function usersView() {
    const view = $('view');
    let r;
    try { r = await api('/users'); } catch (e) { view.replaceChildren(el('p', { class: 'err', textContent: e.message })); return; }
    const roleSel = (value, onchange) => { const s = el('select', { onchange: (e) => onchange(e.target.value) }, r.roles.map((x) => el('option', { value: x.id, textContent: x.label, selected: x.id === value }))); return s; };
    const msg = el('p', { class: 'muted' });
    const f = { name: el('input', { type: 'text', maxLength: 80 }), email: el('input', { type: 'email', maxLength: 120 }), pw: el('input', { type: 'text', autocomplete: 'off', placeholder: '8 caractères minimum' }), role: roleSel('teacher', () => {}) };
    const pend = r.users.filter((u) => u.pending);
    const act = async (fn) => { try { await fn(); usersView(); } catch (e) { msg.textContent = e.message; msg.className = 'err'; } };
    view.replaceChildren(
      pend.length ? el('div', { class: 'card', style: 'border-color:#d9a400' }, el('h2', { style: 'margin-top:0', textContent: 'Demandes de compte en attente (' + pend.length + ')' }),
        ...pend.map((u) => el('div', { class: 'row', style: 'margin:8px 0' }, el('span', { textContent: u.name + ' · ' + u.email }), el('span', { class: 'spacer' }),
          el('button', { class: 'primary', textContent: 'Confirmer', onclick: () => act(() => api('/users/' + u.id + '/approve', { method: 'POST', body: {} })) }),
          arm(el('button', { class: 'danger' }), 'Refuser', 'Confirmer le refus', () => act(() => api('/users/' + u.id, { method: 'DELETE' })))))) : '',
      el('h2', { textContent: 'Utilisateurs et rôles' }),
      el('div', { class: 'notice' }, el('strong', { textContent: 'Rôles : ' }), 'Administrateur = confirme ou crée les comptes enseignants et voit tous les examens. Enseignant = crée ses examens (sujet, corrigé, barème), partage le lien aux étudiants et récupère les notes. La correction est automatique.'),
      el('div', { class: 'tablewrap' }, el('table', {}, el('thead', {}, el('tr', {}, ['Nom', 'E-mail', 'Rôle', 'Statut', ''].map((t) => el('th', { textContent: t })))),
        el('tbody', {}, r.users.map((u) => el('tr', {},
          el('td', { textContent: u.name + (u.id === me.id ? ' (vous)' : '') }), el('td', { textContent: u.email }),
          el('td', {}, roleSel(u.role, (v) => act(() => api('/users/' + u.id, { method: 'PATCH', body: { role: v } })))),
          el('td', { textContent: u.pending ? 'en attente' : u.active ? 'actif' : 'désactivé' }),
          el('td', {}, el('div', { class: 'row' },
            el('button', { textContent: u.active ? 'Désactiver' : 'Réactiver', disabled: u.id === me.id, onclick: () => act(() => api('/users/' + u.id, { method: 'PATCH', body: { active: !u.active } })) }),
            el('button', { textContent: 'Nouveau mot de passe', onclick: () => { const pw = prompt('Nouveau mot de passe pour ' + u.name + ' (8 caractères minimum) :'); if (pw) act(() => api('/users/' + u.id, { method: 'PATCH', body: { password: pw } })); } }),
            arm(el('button', { class: 'danger', disabled: u.id === me.id }), 'Supprimer', 'Confirmer', () => act(() => api('/users/' + u.id, { method: 'DELETE' })))))))))),
      el('div', { class: 'card' }, el('h2', { style: 'margin-top:0', textContent: 'Créer un compte' }),
        el('label', { textContent: 'Nom et prénom' }), f.name, el('label', { textContent: 'Adresse e-mail (identifiant de connexion)' }), f.email,
        el('label', { textContent: 'Mot de passe provisoire (à communiquer à la personne)' }), f.pw, el('label', { textContent: 'Rôle' }), f.role,
        el('div', { class: 'row', style: 'margin-top:12px' }, el('button', { class: 'primary', textContent: 'Créer le compte', onclick: () => act(() => api('/users', { method: 'POST', body: { name: f.name.value, email: f.email.value, password: f.pw.value, role: f.role.value } })) }))),
      el('div', { class: 'card' }, el('h2', { style: 'margin-top:0', textContent: 'Sauvegarde' }),
        el('p', { class: 'muted', textContent: 'Sur un hébergement gratuit sans disque, les données sont perdues à chaque redémarrage. Téléchargez une sauvegarde avant d’arrêter ou de redéployer, puis restaurez-la ensuite.' }),
        el('div', { class: 'row' }, el('button', { textContent: 'Télécharger la sauvegarde', onclick: () => download('/api/admin/backup', 'sauvegarde-quiz.json') }),
          el('label', { class: 'check' }, el('span', { textContent: 'Restaurer : ' }), el('input', { type: 'file', accept: '.json', onchange: async (e) => {
            const fl = e.target.files[0]; if (!fl) return;
            try { const j = JSON.parse(await fl.text()); const out = await api('/admin/restore', { method: 'POST', body: j }); msg.textContent = 'Restauré : ' + out.users + ' compte(s), ' + out.exams + ' examen(s). Reconnectez-vous.'; msg.className = 'muted'; signedOut(); }
            catch (er) { msg.textContent = er.message; msg.className = 'err'; }
          } })))),
      msg);
  }

  /* ================= démarrage ================= */
  (async function boot() {
    if (token) {
      try { me = (await api('/auth/me')).user; enter(); return; } catch { token = null; }
    }
    showAuth();
  })();
})();
