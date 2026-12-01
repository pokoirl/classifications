// Génération des cartes à partir de book.json (schéma v2, voir SCHEMA.md du livre).
//
// 1. Règles : une carte par condition, « Si <condition> → ? » ; réponse vérifiée contre « cle ».
// 2. Tableaux « grades » : par défaut constatation → grade (on montre les critères, on tape le code).
//    Exceptions (le code n'est pas un grade qu'on attribue devant une image) : code → sens, réponse vérifiée contre « cle ».
// 3. Tableaux « matrice » : « <ligne> + <colonne> → ? » vérifié contre « cles » ; case null jamais demandée.
//    Matrices où la case décrit l'image et la ligne/colonne est le grade : retournées (constatation → grade).
//
// Un tableau peut aussi porter son propre réglage dans le livre : t.carte = "constatation" | "code",
// t.colonnes_cachees = [noms de colonnes], et pour une matrice t.carte = "ligne" | "colonne" (retournée) | "case".

export const TIER_ORDER = ['Radio', 'Écho', 'TDM', 'IRM'];

const CODE_TO_MEANING = new Set([
  'SEIN-01-T1', // BI-RADS : catégories (catégorie → sens)
  'SEIN-03-T1', // Lésions B3 → conduite
  'CARD-01-T1', // Artère → segments
  'CARD-06-T2', // Plaque à haut risque → signes
  'ABD-05-T2',  // CTSI : composante → points
  'ABD-08-T1',  // LI-RADS : catégorie → sens
  'ABD-10-T1',  // Polypes : situation → conduite
  'NEU-04-T2',  // Seuils d'atrophie
  'ONC-01-T1',  // Symboles TNM
  'URO-05-T1',  // Index de résistance : contexte → seuils
]);

// Colonnes qui donnent la réponse ou la conséquence : jamais montrées dans la question constatation → grade
const HIDDEN_COLS = {
  'CARD-05-T1': ['Risque'],
  'TRAU-01-T1': ['Stabilité'],
  'ABD-01-T1': ['Gharbi', 'Activité'],
  'ABD-07-T1': ['Traitement de référence'],
  'GYN-03-T1': ['AFS'],
  'ORL-01-T1': ['Cytoponction si'],
  'ORL-01-T3': ['Ponction / surveillance'],
  'MSK-01-T1': ['Malignité'],
  'NEU-02-T1': ['Grade'],
  'PED-01-T1': ['Moyen mnémotechnique'],
};

const MATRIX_ROW_FLIP = new Set(['TRAU-03-T1', 'ABD-02-T1', 'URO-01-T1']); // case → code de ligne
const MATRIX_COL_FLIP = new Set(['GYN-04-T1']);                           // case → en-tête de colonne

const EMPTY = new Set(['', '—', '-', 'idem']);
const isEmpty = s => EMPTY.has(String(s || '').trim().toLowerCase());

function hash(s) { // court et stable
  let h = 5381;
  for (const c of String(s)) h = ((h << 5) + h + c.codePointAt(0)) >>> 0;
  return h.toString(36);
}

export function allFiches(book) {
  return book.chapitres.flatMap(c => c.fiches.map(f => ({ ...f, chapitre: c.titre })));
}

export function buildCards(book) {
  const cards = [];
  let pos = 0;
  const push = c => { c.pos = pos++; cards.push(c); };

  for (const f of allFiches(book)) {
    const ctx = { fiche: f.id, titreFiche: f.titre, chapitre: f.chapitre };

    for (const t of f.tableaux || []) {
      const cols = t.colonnes;
      if (t.type === 'grades') {
        const mode = t.carte || (CODE_TO_MEANING.has(t.id) ? 'code' : 'constatation');
        if (mode === 'code') {
          for (const r of t.lignes) {
            push({ id: `G:${r.id}:code`, ...ctx, tier: t.tier, systeme: t.systeme,
              prompt: [{ label: cols[0], text: r.code + (r.nom ? ` (${r.nom})` : '') }], ask: cols[1],
              kind: 'terms', keys: r.cle,
              expected: r.cells.map((c, i) => ({ label: cols[i + 1], text: c })).filter(x => !isEmpty(x.text)) });
          }
        } else {
          const hidden = new Set(t.colonnes_cachees || HIDDEN_COLS[t.id] || []);
          const rows = t.lignes.map(r => {
            const shown = r.cells.map((c, i) => ({ label: cols[i + 1], text: c }))
              .filter(x => !hidden.has(x.label) && !isEmpty(x.text));
            return { r, shown, sig: shown.map(x => x.text).join('|') };
          });
          for (const { r, shown, sig } of rows) {
            if (!shown.length) continue;
            const codes = [...new Set(rows.filter(o => o.sig === sig).map(o => o.r.code))]; // critères identiques → tous acceptés
            push({ id: `G:${r.id}:constat`, ...ctx, tier: t.tier, systeme: t.systeme,
              prompt: shown, ask: cols[0], kind: 'code', keys: codes,
              expected: [{ label: cols[0], text: codes.join(' ou ') + (r.nom ? ` (${r.nom})` : '') }] });
          }
        }
      } else if (t.type === 'matrice') {
        const mode = t.carte || (MATRIX_ROW_FLIP.has(t.id) ? 'ligne' : MATRIX_COL_FLIP.has(t.id) ? 'colonne' : 'case');
        for (const r of t.lignes) {
          r.cells.forEach((cell, j) => {
            if (r.cles[j] == null || isEmpty(cell)) return;
            const colName = cols[j + 1];
            if (mode === 'case') {
              push({ id: `M:${r.id}:${j}`, ...ctx, tier: t.tier, systeme: t.systeme,
                prompt: [{ label: cols[0], text: r.code }, { label: '', text: colName }], ask: '',
                kind: 'terms', keys: r.cles[j], expected: [{ label: '', text: cell }] });
            } else if (mode === 'ligne') {
              const codes = [...new Set(t.lignes.filter(o => o.cells[j] === cell).map(o => o.code))];
              push({ id: `M:${r.id}:${j}:ligne`, ...ctx, tier: t.tier, systeme: t.systeme,
                prompt: [{ label: colName, text: cell }], ask: cols[0], kind: 'code', keys: codes,
                expected: [{ label: cols[0], text: codes.join(' ou ') }] });
            } else { // colonne
              const heads = [...new Set(r.cells.map((c, k) => c === cell ? cols[k + 1] : null).filter(Boolean))];
              push({ id: `M:${r.id}:${j}:colonne`, ...ctx, tier: t.tier, systeme: t.systeme,
                prompt: [{ label: r.code, text: cell }], ask: 'Grade', kind: 'code', keys: heads,
                expected: [{ label: '', text: heads.join(' ou ') }] });
            }
          });
        }
      }
    }

    for (const r of f.regles || []) {
      for (const s of r.si) {
        push({ id: `R:${r.id}:${hash(s)}`, ...ctx, tier: f.tier, systeme: f.titre,
          prompt: [{ label: 'Si', text: s }], ask: 'Conduite', kind: 'terms', keys: [r.cle],
          expected: [{ label: '', text: r.alors }] });
      }
    }
  }

  // Ordre des nouvelles cartes : tier (Radio → Écho → TDM → IRM), puis ordre du livre
  cards.sort((a, b) => (TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier)) || (a.pos - b.pos));
  cards.forEach((c, i) => { c.order = i; });
  return cards;
}
