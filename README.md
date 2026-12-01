# Classifications — offline review app (PWA)

The repo holds the app and the book (data/book.json, data/extended.json). Everything is cached on the phone: after the first opening with internet, the app works fully offline.

## First setup
1. On github.com: New repository → name `classifications` → Public → Create.
2. "uploading an existing file" → drag in everything from this folder (index.html, manifest.webmanifest, sw.js, README.md and the folders css, js, icons, data) → Commit changes.
3. Settings → Pages → Source: Deploy from a branch → Branch `main`, folder `/ (root)` → Save. Wait 1–2 minutes.
4. On the phone, open https://pokoirl.github.io/classifications/ in Chrome → ⋮ → « Ajouter à l'écran d'accueil ».
5. Open the app once with internet: the book loads by itself. From then on it works offline.

## App updates
Upload the changed files to the repo (same drag and drop, they replace the old ones). Next time the phone opens the app with internet, a « Nouvelle version disponible — Recharger » bar appears; after reloading, « Quoi de neuf » shows the changes.
Every update changes the version in two places: `js/version.js` (VERSION + CHANGES) and `sw.js` (VERSION).

## Book updates
Replace data/book.json (and data/extended.json if it changed) in the repo AND change the version in js/version.js and sw.js, like any app update.
Without the version change, phones keep the old cached book.
On reload, « Quoi de neuf » shows « Livre mis à jour (ancienne → nouvelle version) ». Progress is kept per card ID:
- rules: rule ID + condition text (a reworded condition starts over),
- grades: row ID + direction,
- matrices: row ID + column.
Codes stay stable as long as fiches, tables and rows are only added at the end (see SCHEMA.md).
Réglages → « Importer book.json / extended.json » still works as a manual backup route.

## Backups
Progress exists only in Chrome on that phone. Réglages → « Exporter la progression » saves a file; « Importer une progression » restores it (new phone, cleared Chrome data).

## How cards are made (js/cards.js)
- Rules: one card per condition, « Si <condition> → Conduite ? », checked against `cle`.
- Grades tables: finding → grade by default (criteria shown, you type the code). Consequence columns are hidden (`HIDDEN_COLS`).
  Ten tables stay code → meaning (`CODE_TO_MEANING`): BI-RADS catégories, lésions B3, territoires coronaires, plaque à haut risque, CTSI, LI-RADS catégories, polypes vésiculaires, seuils d'atrophie, symboles TNM, index de résistance.
- Matrices: « ligne + colonne → ? » checked against `cles` (null never asked). Flipped to finding → grade: AAST, T digestif, Bosniak (`MATRIX_ROW_FLIP`), plancher pelvien (`MATRIX_COL_FLIP`).
- A table can carry its own setting in the book: `carte: "constatation" | "code"` (grades), `carte: "case" | "ligne" | "colonne"` (matrices), `colonnes_cachees: [...]`.
- Order: Radio → Écho → TDM → IRM, then book order.

## Answer checking (js/match.js)
Accents, case, spaces and word order ignored; – = -, ≤ = <=, ≥ = >=, 0,5 = 0.5; small linking words ignored but never « pas », « non », « sans ».
Typos: 0 for words ≤ 3 letters, 1 for 4–7, 2 for ≥ 8; numbers and symbols exact. Codes exact (IIF ≠ II, 3 ≠ III).
Synonyms: scanner = TDM, angioscanner = angio-TDM.

## Scheduling (js/fsrs.js, js/scheduler.js)
FSRS-4.5, default parameters, 85 % recall target. Correct = Bien, wrong = À revoir, « J'avais juste » = Bien.
Daily goal 15/30/40/50 = total cards: due reviews first (most overdue first), new cards fill the rest, extra reviews carry over. Wrong cards come back at the end of the session (not counted). Due dates on weekends or holidays move to the next working day.

## Holidays (js/holidays.js)
Fixed: 1 Jan, 11 Jan, 14 Jan, 1 May, 30 Jul, 14 Aug, 20 Aug, 21 Aug, 31 Oct (Fête de l'Unité, from 2026), 6 Nov, 18 Nov.
Religious (2 days Aïd Al Fitr, Aïd Al Adha, Aïd Al Mawlid; 1 day 1er Moharram):
- 2026: official Habous announcements (Fitr 20 Mar, Adha 27 May, Moharram 17 Jun, Mawlid 25 Aug).
- 2027–2030: timeanddate.com predictions ("Tentative Date"); Morocco decides by moon sighting, so a date can move by a day. Correct it in Réglages (« Férié » → « Travaillé ») or « Aujourd'hui est férié ».
After 2030 the app warns that the religious dates need an update.
