import { VERSION, CHANGES } from './version.js';
import { kvGet, kvSet, stateAll, statePut, stateReplaceAll, askPersist } from './db.js';
import { buildCards, allFiches, TIER_ORDER } from './cards.js';
import { checkTerms, checkCode, answerKey } from './match.js';
import { buildPlan, gradeCard, nextCardId } from './scheduler.js';
import { today, offReason, holidaysOfYear, LAST_LUNAR_YEAR, addDays, parse } from './holidays.js';

const GOALS = [15, 30, 40, 50];
const $ = s => document.querySelector(s);
const main = () => $('#main');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const S = {
  book: null, extended: null, cards: [], byId: {}, states: {}, settings: { goal: 30 },
  overrides: {}, accepted: {}, plan: null, tab: 'reviser', answer: null, ficheCss: '',
};

// ---------- démarrage ----------
async function init() {
  S.ficheCss = await fetch('fiche.css').then(r => r.text()).catch(() => '');
  S.book = await kvGet('book');
  S.extended = await kvGet('extended');
  S.settings = { goal: 30, ...(await kvGet('settings')) };
  S.overrides = (await kvGet('overrides')) || {};
  S.accepted = (await kvGet('accepted')) || {};
  for (const st of await stateAll()) S.states[st.id] = st;
  if (S.book) indexCards();
  const bookMsgs = await loadBundled();
  document.querySelectorAll('nav button').forEach(b => b.onclick = () => go(b.dataset.tab));
  $('#ver').textContent = 'v' + VERSION;
  const seen = await kvGet('seenVersion');
  if (seen !== VERSION || bookMsgs.length) { await kvSet('seenVersion', VERSION); showChanges(seen === VERSION ? VERSION : seen, false, bookMsgs); }
  registerSW();
  go('reviser');
}

function indexCards() {
  S.cards = buildCards(S.book);
  S.byId = Object.fromEntries(S.cards.map(c => [c.id, c]));
}

function go(tab) {
  S.tab = tab;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  ({ reviser: viewReview, progres: viewProgress, extended: viewExtended, reglages: viewSettings })[tab]();
  window.scrollTo(0, 0);
}

// ---------- Réviser ----------
async function ensurePlan() {
  const d = today();
  let plan = await kvGet('plan');
  if (!plan || plan.date !== d) {
    plan = buildPlan(S.cards, S.states, d, S.settings.goal);
    await kvSet('plan', plan);
  }
  plan.queue = plan.queue.filter(id => S.byId[id]);           // livre mis à jour : cartes disparues retirées
  plan.relearn = plan.relearn.filter(id => S.byId[id]);
  S.plan = plan;
}

async function viewReview() {
  if (!S.book) return viewImportFirst();
  const d = today();
  const off = offReason(d, S.overrides);
  const head = `<div class="date">${dateLong(d)}</div>`;
  if (off) {
    const isHoliday = !/^(Samedi|Dimanche)$/.test(off);
    main().innerHTML = `${head}<div class="panel center"><div class="big">Pas de cartes aujourd'hui</div><p>${esc(off)}</p>
      ${isHoliday ? `<button class="sec" id="notoff">Ce n'est pas férié : réviser</button>` : ''}</div>${lunarWarning(d)}`;
    if (isHoliday) $('#notoff').onclick = async () => { S.overrides[d] = 'travail'; await kvSet('overrides', S.overrides); go('reviser'); };
    return;
  }
  await ensurePlan();
  const id = nextCardId(S.plan);
  if (S.answer && S.answer.id) return renderAnswer();
  if (!id) return viewDone(head);
  renderQuestion(S.byId[id], head);
}

function counter() {
  const n = S.plan.queue.length, done = S.plan.queue.filter(id => S.plan.done[id]).length;
  const extra = S.plan.relearn.length ? ` · ${S.plan.relearn.length} à reprendre` : '';
  return `<div class="count"><div class="bar"><i style="width:${n ? done / n * 100 : 100}%"></i></div><span>${done} / ${n}${extra}</span></div>`;
}

function ctxLine(c) {
  return `<div class="ctx"><span class="tier t-${tierClass(c.tier)}">${esc(c.tier)}</span><span class="fid">${esc(c.fiche)}</span> ${esc(c.systeme)}</div>`;
}
const tierClass = t => ({ 'Radio': 'radio', 'Écho': 'echo', 'TDM': 'tdm', 'IRM': 'irm' }[t] || 'x');

function promptHtml(c, answered = false) {
  const lines = c.prompt.map(p => `<div class="pl">${p.label ? `<b>${esc(p.label)}</b> ` : ''}${esc(p.text)}</div>`).join('');
  const isRepeat = answered ? false : S.plan.done[c.id] === 'ko';
  const isNew = !answered && S.plan.isNew && S.plan.isNew[c.id] && !isRepeat;
  return `${ctxLine(c)}<div class="q">${lines}<div class="ask">→ ${c.ask ? esc(c.ask) + ' ' : ''}?</div></div>
    ${isNew ? '<div class="newtag">Nouvelle carte</div>' : ''}${isRepeat ? '<div class="newtag">À reprendre</div>' : ''}`;
}

function renderQuestion(c, head) {
  main().innerHTML = `${head}${counter()}<div class="card">${promptHtml(c)}
    <textarea id="ans" rows="2" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="Votre réponse"></textarea></div>
    <div class="actions"><button class="sec" id="idk">Je ne sais pas</button><button id="ok">Valider</button></div>`;
  const ta = $('#ans');
  ta.focus();
  ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(c, ta.value); } };
  $('#ok').onclick = () => submit(c, ta.value);
  $('#idk').onclick = () => submit(c, '');
}

function isCorrect(c, text) {
  if (!text.trim()) return false;
  if ((S.accepted[c.id] || []).includes(answerKey(text))) return true;   // déjà validée par « J'avais juste »
  return c.kind === 'code' ? checkCode(c.keys, text, `${c.systeme} ${c.ask}`) : checkTerms(c.keys, text);
}

async function submit(c, text) {
  const ok = isCorrect(c, text);
  const p = S.plan;
  const repeat = p.done[c.id] === 'ko';
  if (!repeat) {
    // première réponse du jour sur cette carte : elle compte pour la planification
    p.prev[c.id] = S.states[c.id] || null;
    const st = gradeCard(c.id, S.states[c.id], ok, p.date, S.overrides);
    S.states[c.id] = st; await statePut(st);
    p.done[c.id] = ok ? 'ok' : 'ko';
    if (!ok) p.relearn.push(c.id);
  } else {
    // reprise en fin de séance : ne change pas la planification
    p.relearn = p.relearn.filter(x => x !== c.id);
    if (!ok) p.relearn.push(c.id);
  }
  await kvSet('plan', p);
  S.answer = { id: c.id, text, ok, repeat };
  renderAnswer();
}

function renderAnswer() {
  const a = S.answer, c = S.byId[a.id];
  const exp = c.expected.map(e => `<div class="pl">${e.label ? `<b>${esc(e.label)}</b> ` : ''}${esc(e.text)}</div>`).join('');
  const keys = c.kind === 'terms' && c.keys.length ? `<div class="keys">Mots exigés : ${c.keys.map(k => `<span>${esc(k)}</span>`).join('')}</div>` : '';
  main().innerHTML = `<div class="date">${dateLong(today())}</div>${counter()}<div class="card">${promptHtml(c, true)}
    <div class="verdict ${a.ok ? 'good' : 'bad'}">${a.ok ? 'Juste' : 'Faux'}</div>
    ${a.text.trim() ? `<div class="yours"><b>Votre réponse</b> ${esc(a.text)}</div>` : ''}
    <div class="exp"><div class="lbl">Réponse attendue</div>${exp}${keys}</div>
    ${sourceOf(c.fiche) ? `<div class="src">Source : ${esc(sourceOf(c.fiche))}</div>` : ''}</div>
    <div class="actions col">
      <button class="sec" id="fiche">Voir la fiche</button>
      ${a.ok ? '' : `<button class="sec" id="override">J'avais juste</button>`}
      <button id="next">Suivant</button></div>`;
  $('#fiche').onclick = () => openFiche(c.fiche);
  if (!a.ok) $('#override').onclick = () => overrideAnswer();
  $('#next').onclick = () => { S.answer = null; go('reviser'); };
}

function sourceOf(fid) {
  const f = S.book.chapitres.flatMap(c => c.fiches).find(x => x.id === fid);
  return f ? f.source : '';
}

async function overrideAnswer() {
  const a = S.answer, p = S.plan;
  // Retenir cette réponse pour cette carte : elle sera acceptée les prochaines fois
  if (a.text.trim()) {
    const k = answerKey(a.text);
    const list = S.accepted[a.id] || (S.accepted[a.id] = []);
    if (!list.includes(k)) { list.push(k); await kvSet('accepted', S.accepted); }
  }
  p.relearn = p.relearn.filter(x => x !== a.id);
  if (!a.repeat) {
    const st = gradeCard(a.id, p.prev[a.id], true, p.date, S.overrides);
    S.states[a.id] = st; await statePut(st);
    p.done[a.id] = 'ok';
  }
  await kvSet('plan', p);
  a.ok = true;
  renderAnswer();
}

function viewDone(head) {
  const p = S.plan;
  const n = p.queue.length, ok = p.queue.filter(id => p.done[id] === 'ok').length;
  const nd = nextWorkdayLabel();
  main().innerHTML = `${head}<div class="panel center"><div class="big">Séance terminée</div>
    <p>${n ? `${ok} / ${n} justes du premier coup.` : 'Aucune carte prévue aujourd\'hui.'}</p>
    <p class="muted">Prochaine séance : ${nd}</p></div>
    <div class="panel"><button class="sec small" id="isoff">Aujourd'hui était férié (corriger)</button></div>`;
  $('#isoff').onclick = async () => {
    if (!confirm("Marquer aujourd'hui comme férié ? Les cartes déjà faites restent faites.")) return;
    S.overrides[today()] = 'ferie'; await kvSet('overrides', S.overrides); go('reviser');
  };
}

function nextWorkdayLabel() {
  let d = addDays(today(), 1);
  while (offReason(d, S.overrides)) d = addDays(d, 1);
  return dateLong(d);
}

function lunarWarning(d) {
  return +d.slice(0, 4) > LAST_LUNAR_YEAR
    ? `<div class="panel warn">Les fêtes religieuses après ${LAST_LUNAR_YEAR} ne sont pas dans l'app : mettez-la à jour.</div>` : '';
}

// ---------- Fiche ----------
const PHONE_CSS = `
:host { display:block; }
.fiche { font: 15px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; color:#1b1f24; }
.cols { column-count: 1 !important; }
h1 { font-size: 18px; padding: 6px 10px; }
h2 { font-size: 17px; padding-bottom: 3px; margin-bottom: 4px; }
h2 .n { font-size: 13px; padding: 0 6px; border-radius: 4px; }
h3 { font-size: 15px; margin: 10px 0 3px; }
.meta { font-size: 13px; } .tier { font-size: 11px; padding: 0 5px; border-radius: 4px; }
.tcap { font-size: 13px; margin-top: 10px; } .ttype { font-size: 11px; padding: 0 4px; }
table { font-size: 13.5px; margin: 4px 0 8px; display: block; overflow-x: auto; }
th, td { padding: 4px 6px; }
ul, ol { padding-left: 20px; margin: 3px 0 6px; } li { margin-bottom: 3px; }
.src { font-size: 12px; } figcaption { font-size: 12.5px; }
figure { margin: 8px 0; } figure svg, figure img { width: 100%; height: auto; max-height: none; }
table.rg td.ar { width: 14px; }
`;

function openFiche(fid) {
  const f = allFiches(S.book).find(x => x.id === fid);
  if (!f) return;
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="ovhead"><span>${esc(f.id)}</span><button id="closeF">Fermer</button></div><div class="ovbody"></div>
    <button class="ovclose" id="closeF2">Fermer</button>`;
  document.body.appendChild(ov);
  const host = ov.querySelector('.ovbody');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${S.ficheCss}${PHONE_CSS}</style>${f.html}`;
  const close = () => { ov.remove(); document.body.classList.remove('noscroll'); };
  document.body.classList.add('noscroll');
  ov.querySelector('#closeF').onclick = close;
  ov.querySelector('#closeF2').onclick = close;
}

// ---------- Progrès ----------
async function viewProgress() {
  if (!S.book) return viewImportFirst();
  const d = today();
  const rows = TIER_ORDER.map(t => {
    const cs = S.cards.filter(c => c.tier === t);
    const seen = cs.filter(c => S.states[c.id]);
    const solid = seen.filter(c => S.states[c.id].S >= 21);
    const due = seen.filter(c => S.states[c.id].due <= d);
    return `<tr><td><span class="tier t-${tierClass(t)}">${t}</span></td><td>${cs.length}</td><td>${seen.length}</td><td>${solid.length}</td><td>${due.length}</td></tr>`;
  }).join('');
  const total = S.cards.length, seen = S.cards.filter(c => S.states[c.id]).length;
  // prévisions : révisions dues sur les 10 prochains jours ouvrés
  const fc = [];
  let day = d;
  while (fc.length < 10) {
    if (!offReason(day, S.overrides)) {
      const n = S.cards.filter(c => S.states[c.id] && S.states[c.id].due === day).length
        + (fc.length === 0 ? S.cards.filter(c => S.states[c.id] && S.states[c.id].due < day).length : 0);
      fc.push([day, n]);
    }
    day = addDays(day, 1);
  }
  const mx = Math.max(1, ...fc.map(x => x[1]));
  const left = total - seen;
  main().innerHTML = `<h2>Progrès</h2>
    <div class="panel"><div class="big">${seen} / ${total}</div><p class="muted">cartes déjà vues · ${allFiches(S.book).length} fiches · livre ${esc(S.book.version)}</p>
    <p class="muted">${left} nouvelles cartes restantes.</p></div>
    <div class="panel"><table class="t"><tr><th>Tier</th><th>Cartes</th><th>Vues</th><th>Solides*</th><th>Dues</th></tr>${rows}</table>
    <p class="muted small">* intervalle de révision ≥ 3 semaines.</p></div>
    <div class="panel"><div class="lbl">Révisions prévues (10 prochains jours ouvrés)</div>
    ${fc.map(([dd, n]) => `<div class="fc"><span>${dateShort(dd)}</span><div class="bar"><i style="width:${n / mx * 100}%"></i></div><b>${n}</b></div>`).join('')}
    <p class="muted small">Au-delà de l'objectif quotidien, les révisions passent au jour suivant.</p></div>`;
}

// ---------- Extended ----------
function viewExtended() {
  if (!S.extended) {
    main().innerHTML = `<h2>Liste Extended</h2><div class="panel"><p>Importez <b>extended.json</b> dans Réglages → Importer.</p></div>`;
    return;
  }
  const inDeck = new Set(allFiches(S.book || { chapitres: [] }).map(f => f.id));
  const list = S.extended.systemes;
  const render = q => {
    const qq = q.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const hit = s => !qq || [s.id, s.systeme, s.systeme_en, s.chapitre, s.tier, s.modalites].join(' ').toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '').includes(qq);
    const groups = {};
    for (const s of list.filter(hit)) (groups[s.chapitre] ||= []).push(s);
    $('#extlist').innerHTML = Object.entries(groups).map(([ch, ss]) => `<div class="lbl">${esc(ch)}</div>` +
      ss.map(s => `<div class="ext"><div><span class="fid">${esc(s.id)}</span> <span class="tier t-${tierClass(s.tier)}">${esc(s.tier)}</span></div>
        <div>${esc(s.systeme)}</div><div class="muted small">${esc(s.modalites)} · ${esc(s.statut)}${s.fiche && inDeck.has(s.fiche) ? ' · dans le deck' : ''}</div></div>`).join('')).join('')
      || '<p class="muted">Aucun résultat.</p>';
  };
  main().innerHTML = `<h2>Liste Extended</h2><p class="muted">${list.length} systèmes · ${esc(S.extended.version)}</p>
    <input id="q" type="search" placeholder="Rechercher"><div id="extlist"></div>`;
  $('#q').oninput = e => render(e.target.value);
  render('');
}

// ---------- Réglages ----------
async function viewSettings() {
  const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false;
  const y = +today().slice(0, 4);
  const hol = [y, y + 1].flatMap(holidaysOfYear).filter(h => h.date >= today() && parse(h.date).getDay() % 6 !== 0);
  main().innerHTML = `<h2>Réglages</h2>
    <div class="panel"><div class="lbl">Objectif quotidien (cartes)</div>
      <div class="seg">${GOALS.map(g => `<button data-g="${g}" class="${S.settings.goal === g ? 'on' : ''}">${g}</button>`).join('')}</div>
      <p class="muted small">Révisions dues d'abord, puis nouvelles cartes jusqu'à l'objectif.</p></div>
    <div class="panel"><div class="lbl">Livre</div>
      <p>${S.book ? `${esc(S.book.version)} · ${S.cards.length} cartes` : 'Aucun livre importé'}<br>${S.extended ? `Extended ${esc(S.extended.version)}` : 'Liste Extended non importée'}</p>
      <p class="muted small">Le livre est fourni avec l'app et se met à jour avec elle. Import manuel possible :</p>
      <label class="btn sec">Importer book.json / extended.json<input id="imp" type="file" accept=".json,application/json" multiple hidden></label>
      <div id="impmsg"></div></div>
    <div class="panel"><div class="lbl">Sauvegarde de la progression</div>
      <p class="muted small">La progression n'existe que sur ce téléphone. Exportez-la de temps en temps (Drive, e-mail).
      Stockage protégé par Android : <b>${persisted ? 'oui' : 'non'}</b><br>
      Réponses ajoutées avec « J'avais juste » : <b>${Object.values(S.accepted).reduce((n, l) => n + l.length, 0)}</b> (incluses dans l'export)</p>
      <div class="actions col"><button class="sec" id="exp">Exporter la progression</button>
      <label class="btn sec">Importer une progression<input id="impP" type="file" accept=".json,application/json" hidden></label></div></div>
    <div class="panel"><div class="lbl">Prochains jours fériés (semaine)</div>
      ${hol.map(h => {
        const o = S.overrides[h.date];
        return `<div class="hol"><span>${dateShort(h.date)} · ${esc(h.nom)} <i class="muted">${h.statut}</i></span>
          <button class="tiny ${o === 'travail' ? 'on' : ''}" data-d="${h.date}">${o === 'travail' ? 'Travaillé' : 'Férié'}</button></div>`;
      }).join('')}
      <button class="sec small" id="todayoff">Aujourd'hui est férié</button>
      <p class="muted small">Les dates religieuses 2027–2030 sont des prévisions (observation du croissant). Touchez « Férié » pour le changer en jour travaillé si la date réelle diffère ; un jour férié imprévu se corrige sur l'écran Réviser.</p></div>
    <div class="panel"><div class="lbl">Version</div><p>v${VERSION}</p><button class="sec" id="chg">Quoi de neuf</button></div>`;

  document.querySelectorAll('.seg button').forEach(b => b.onclick = async () => {
    S.settings.goal = +b.dataset.g; await kvSet('settings', S.settings);
    if (S.book && !offReason(today(), S.overrides)) {
      await ensurePlan();
      const keep = Object.fromEntries(S.plan.queue.filter(id => S.plan.done[id]).map(id => [id, S.plan.done[id]]));
      const np = buildPlan(S.cards, stateWithout(keep), today(), S.settings.goal, keep);
      np.relearn = S.plan.relearn; np.prev = S.plan.prev;
      await kvSet('plan', np);
    }
    viewSettings();
  });
  $('#imp').onchange = e => importFiles(e.target.files);
  $('#exp').onclick = exportProgress;
  $('#impP').onchange = e => importProgress(e.target.files[0]);
  $('#chg').onclick = () => showChanges(null, true);
  $('#todayoff').onclick = async () => {
    if (!confirm("Marquer aujourd'hui comme férié (pas de cartes) ?")) return;
    S.overrides[today()] = 'ferie'; await kvSet('overrides', S.overrides); go('reviser');
  };
  document.querySelectorAll('.hol button').forEach(b => b.onclick = async () => {
    const d = b.dataset.d;
    if (S.overrides[d] === 'travail') delete S.overrides[d]; else S.overrides[d] = 'travail';
    await kvSet('overrides', S.overrides); viewSettings();
  });
}

// états sans les cartes déjà faites aujourd'hui (pour recalculer le reste de la séance)
function stateWithout(keep) {
  const m = { ...S.states };
  for (const id of Object.keys(keep)) delete m[id];
  return m;
}

function viewImportFirst() {
  main().innerHTML = `<div class="panel"><div class="big">Livre non chargé</div>
    <p>Le livre se charge tout seul à la première ouverture avec internet. Ouvrez l'app une fois connecté, ou importez <b>book.json</b> depuis le téléphone.</p>
    <label class="btn">Choisir les fichiers<input id="imp" type="file" accept=".json,application/json" multiple hidden></label><div id="impmsg"></div></div>`;
  $('#imp').onchange = e => importFiles(e.target.files);
}

// Livre et liste Extended fournis avec l'app (à la racine du dépôt, mis en cache hors ligne par sw.js).
// Chargés à chaque ouverture ; appliqués seulement si leur version diffère de celle déjà enregistrée.
async function loadBundled() {
  const msgs = [];
  for (const f of ['book.json', 'extended.json']) {
    try {
      const r = await fetch(f, { cache: 'no-cache' });
      if (!r.ok) continue;
      const data = await r.json();
      const cur = Array.isArray(data.chapitres) ? S.book : S.extended;
      if (cur && cur.version === data.version) continue;
      const m = await applyData(data);
      if (m) msgs.push(m);
    } catch { /* hors ligne et pas en cache : on garde la copie enregistrée */ }
  }
  if (msgs.length) askPersist();
  return msgs;
}

// Enregistre un livre (book.json) ou une liste Extended ; la progression est gardée par identifiant de carte.
async function applyData(data, name = '') {
  if (data && Array.isArray(data.chapitres)) {
    const before = new Set(S.cards.map(c => c.id));
    let cards;
    try { cards = buildCards(data); } catch (e) { return `${esc(name || 'book.json')} : livre non conforme (${esc(e.message)}).`; }
    const added = cards.filter(c => !before.has(c.id)).length;
    const kept = cards.filter(c => S.states[c.id]).length;
    const old = S.book ? S.book.version : null;
    S.book = data; await kvSet('book', data); indexCards();
    const plan = await kvGet('plan');
    if (plan) { plan.queue = plan.queue.filter(id => S.byId[id]); await kvSet('plan', plan); }
    return old
      ? `Livre mis à jour (${esc(old)} → ${esc(data.version)}) : ${cards.length} cartes, ${added} nouvelles. Progression conservée sur ${kept} cartes.`
      : `Livre ${esc(data.version)} chargé : ${cards.length} cartes.`;
  }
  if (data && Array.isArray(data.systemes)) {
    S.extended = data; await kvSet('extended', data);
    return `Liste Extended ${esc(data.version)} : ${data.systemes.length} systèmes.`;
  }
  return `${esc(name)} : ni book.json ni extended.json.`;
}

async function importFiles(files) {
  const msgs = [];
  for (const file of files) {
    let data;
    try { data = JSON.parse(await file.text()); } catch { msgs.push(`${esc(file.name)} : fichier JSON illisible.`); continue; }
    msgs.push(await applyData(data, file.name));
  }
  const p = await askPersist();
  if (S.tab === 'reviser') { go('reviser'); }
  else viewSettings().then(() => { $('#impmsg').innerHTML = msgs.map(m => `<p>${m}</p>`).join('') + (p ? '' : '<p class="muted small">Android n\'a pas accordé le stockage protégé : exportez la progression régulièrement.</p>'); });
}

// Liste lisible des réponses ajoutées, pour corriger les clés du livre
function acceptedReport() {
  return Object.entries(S.accepted).map(([id, ks]) => {
    const c = S.byId[id];
    return { carte: id, question: c ? c.prompt.map(p => p.text).join(' / ') : '', cle: c ? c.keys : [], reponses: ks };
  });
}

async function exportProgress() {
  const data = { app: 'classifications', version: VERSION, date: today(), settings: S.settings, overrides: S.overrides,
    accepted: S.accepted, acceptedText: acceptedReport(),
    plan: await kvGet('plan'), states: Object.values(S.states) };
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `classifications-progression-${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function importProgress(file) {
  if (!file) return;
  let data;
  try { data = JSON.parse(await file.text()); } catch { return alert('Fichier illisible.'); }
  if (data.app !== 'classifications' || !Array.isArray(data.states)) return alert("Ce n'est pas une sauvegarde de cette app.");
  if (!confirm(`Remplacer la progression actuelle par celle du ${data.date} (${data.states.length} cartes vues) ?`)) return;
  await stateReplaceAll(data.states);
  S.states = Object.fromEntries(data.states.map(s => [s.id, s]));
  S.settings = { goal: 30, ...data.settings }; await kvSet('settings', S.settings);
  S.overrides = data.overrides || {}; await kvSet('overrides', S.overrides);
  S.accepted = data.accepted || {}; await kvSet('accepted', S.accepted);
  await kvSet('plan', data.plan && data.plan.date === today() ? data.plan : null);
  alert('Progression importée.');
  viewSettings();
}

// ---------- Quoi de neuf ----------
function showChanges(prev, all = false, extra = []) {
  const list = all || !prev ? CHANGES : CHANGES.filter(c => c.version !== prev && cmp(c.version, prev) > 0);
  const ov = document.createElement('div');
  ov.className = 'overlay modal';
  ov.innerHTML = `<div class="ovbody"><h2>Quoi de neuf · v${VERSION}</h2>${extra.map(m => `<p><b>${m}</b></p>`).join('')}${list.map(c =>
    `<div class="lbl">v${c.version} · ${c.date}</div><ul>${c.items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>`).join('')}</div>
    <button class="ovclose">OK</button>`;
  document.body.appendChild(ov);
  ov.querySelector('.ovclose').onclick = () => ov.remove();
}
const cmp = (a, b) => { const x = a.split('.').map(Number), y = (b || '0').split('.').map(Number); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };

// ---------- dates ----------
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
function dateLong(s) { const d = parse(s); return `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()}`; }
const MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
function dateShort(s) { const d = parse(s); return `${JOURS[d.getDay()].slice(0, 3)}. ${d.getDate()} ${MOIS_C[d.getMonth()]}`; }

// ---------- mises à jour de l'app ----------
let wantReload = false;
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          const b = document.createElement('div');
          b.className = 'update';
          b.innerHTML = 'Nouvelle version disponible <button>Recharger</button>';
          b.querySelector('button').onclick = () => { wantReload = true; nw.postMessage('skip'); };
          document.body.appendChild(b);
        }
      });
    });
    reg.update();
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (wantReload) { wantReload = false; location.reload(); } });
}

init();
