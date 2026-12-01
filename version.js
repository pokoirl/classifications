// À chaque mise à jour : changer VERSION ici ET dans sw.js, et ajouter une entrée en tête de CHANGES.
export const VERSION = '1.2.1';

export const CHANGES = [
  {
    version: '1.2.1',
    date: '2026-12-01',
    items: ["Codes : le nom du système et « catégorie / grade / stade / type / classe » sont ignorés. « BI-RADS 2 », « catégorie 2 » et « 2 » sont acceptés pour 2 ; « Bosniak IIF » pour IIF ; « Stanford A » ou « A » pour Stanford A."],
  },
  {
    version: '1.2.0',
    date: '2026-12-01',
    items: [
      "« J'avais juste » retient votre réponse pour cette carte : la même formulation sera acceptée aux prochaines révisions.",
      "Synonymes acceptés : prouvé = confirmé = démontré ; suivi = surveillance = contrôle ; très = hautement = fortement ; optionnel = facultatif ; exérèse = résection ; écho = échographie ; scanner = TDM.",
      "« + » et « / » comptent comme « et » / « ou » (ex. « fracture et ostéoporose » accepté pour « fracture + ostéoporose »).",
      "Livre core-v4 : clés raccourcies aux mots qui décident (ex. BI-RADS 6 : « malignité » + « biopsie ») ; variantes acceptées pour certaines réponses.",
      "Les réponses ajoutées sont dans l'export de progression : envoyez-le pour qu'elles soient intégrées au livre.",
    ],
  },
  {
    version: '1.1.1',
    date: '2026-12-01',
    items: ["Tous les fichiers à la racine du dépôt (aucun dossier) : envoi possible depuis un téléphone."],
  },
  {
    version: '1.1.0',
    date: '2026-12-01',
    items: [
      "Le livre et la liste Extended sont fournis avec l'app : plus besoin de les importer, ils se mettent à jour avec l'app.",
      "Tout reste utilisable hors ligne (livre gardé en cache et sur le téléphone).",
      "La source de la fiche s'affiche sous la réponse attendue.",
      "La progression est gardée à chaque mise à jour du livre (cartes identifiées par leur code).",
    ],
  },
  {
    version: '1.0.1',
    date: '2026-12-01',
    items: [
      "« Voir la fiche » : les tableaux à codes longs (ex. plancher pelvien) ne débordent plus.",
      "Livre core-v3 (à importer) : 15 nouveaux schémas (TIRADS, O-RADS, Le Fort, ménisques, Chiari…).",
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-01',
    items: [
      "Première version.",
      "Import du livre (book.json) et de la liste Extended (extended.json) depuis le téléphone ; tout reste hors ligne.",
      "Cartes : règles (Si → conduite), tableaux de grades (constatation → grade ; quelques tableaux code → sens), matrices.",
      "Ordre Radio → Écho → TDM → IRM, puis ordre du livre.",
      "Révisions espacées FSRS, rappel visé 85 % ; objectif 15 / 30 / 40 / 50 cartes par jour.",
      "Pas de cartes le samedi, le dimanche et les jours fériés marocains (2026 officiels, 2027–2030 prévus).",
      "« Voir la fiche » hors ligne, « J'avais juste », export / import de la progression.",
    ],
  },
];
