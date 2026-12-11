// Recherche intelligente : le visiteur décrit un film avec ses propres mots
// (« un prof seul dans l'espace ») et on retrouve les films qui y ressemblent.
//
// Principe (« embeddings ») : un petit modèle d'IA open source, qui tourne ici dans le serveur,
// transforme un texte en une liste de 384 nombres qui résume son SENS. Deux textes au sens proche
// donnent des listes proches, même s'ils n'ont aucun mot en commun (« prof » ≈ « professeur »).
//   1. Au démarrage : on calcule la liste de chaque film (titre, résumé, acteurs, mots-clés…).
//   2. À chaque recherche : on calcule la liste de la phrase tapée, puis on la compare à celle
//      de chaque film (similarité cosinus : plus c'est proche de 1, plus le sens est proche).
//   3. On garde les films qui se détachent nettement d'un film « moyen » (la médiane) :
//      une phrase sans rapport (« zzz », « recette de pizza ») ne fait ressortir aucun film.
// Gratuit et sans clé : le modèle (~120 Mo) est téléchargé une seule fois dans backend/.modeles.

import { env, pipeline } from '@huggingface/transformers';
import { fileURLToPath } from 'node:url';
import { requete } from './db.js';

env.cacheDir = fileURLToPath(new URL('./.modeles', import.meta.url));

// multilingual-e5-small : comprend le français et l'anglais. Comparé à paraphrase-multilingual-MiniLM
// sur nos films, il trouve le bon film en premier 9 fois sur 9 (contre 7 sur 9).
// Il veut savoir ce qui est une question (« query: ») et ce qui est un texte à trouver (« passage: »).
const MODELE = 'Xenova/multilingual-e5-small';
const MAX_RESULTATS = 5;
// Réglages mesurés sur nos 37 films : les bonnes réponses dépassent la médiane de 0,03 à 0,09,
// les phrases sans rapport jamais plus de 0,028.
const AVANCE_MIN = 0.03; // le film doit dépasser le film « moyen » d'au moins ça
const ECART_MAX = 0.025; // et être presque aussi proche que le meilleur
const BONUS_NOM = 0.3; //   « le film avec Zendaya » : l'IA comprend mal les noms propres, on les cherche mot à mot

let extracteur; // le modèle, chargé à la première utilisation
let index; //      les films avec leurs 384 nombres, calculés une seule fois

// « Écoute » → « ecoute » : pour comparer les noms sans se soucier des accents ni des majuscules
const simplifier = (texte) => texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const motsDe = (texte) =>
  simplifier(texte)
    .split(/[^a-z0-9]+/)
    .filter((mot) => mot.length >= 4);

// Texte → 384 nombres (de longueur 1, pour que la similarité soit un simple produit scalaire)
async function vecteur(texte) {
  extracteur ??= pipeline('feature-extraction', MODELE, {
    dtype: 'q8', // version compressée du modèle (nombres sur 8 bits) : 4 fois plus légère
    session_options: { enableCpuMemArena: false }, // pas de réserve de mémoire en plus
  }).catch((erreur) => {
    extracteur = undefined; // échec (pas d'internet au premier lancement…) : on réessaiera
    throw erreur;
  });
  const sortie = await (await extracteur)(texte, { pooling: 'mean', normalize: true });
  return Array.from(sortie.data);
}

const similarite = (a, b) => a.reduce((somme, x, i) => somme + x * b[i], 0);

// Tout ce qui décrit un film, en français et en anglais
const texteFilm = (film) =>
  [
    film.titre,
    film.genre,
    film.synopsis,
    film.traductions?.en?.genre,
    film.traductions?.en?.synopsis,
    film.acteurs.join(', '),
    film.motsCles.join(', '),
  ]
    .filter(Boolean)
    .join('. ');

async function construireIndex() {
  const films = await requete(`select id, titre, realisateur, genre, synopsis, acteurs,
    mots_cles as "motsCles", traductions from films order by id`);
  const resultat = [];
  // Un film à la fois : un peu plus lent qu'en bloc, mais bien moins gourmand en mémoire
  for (const film of films) {
    resultat.push({
      id: film.id,
      vecteur: await vecteur('passage: ' + texteFilm(film)),
      noms: new Set(motsDe([film.realisateur, ...film.acteurs].join(' '))),
    });
  }
  return resultat;
}

// Appelé au démarrage du serveur, pour que la première recherche soit déjà rapide.
// (Si les films changent — npm run db:installer — il suffit de relancer le serveur.)
export function preparerRecherche() {
  index ??= construireIndex().catch((erreur) => {
    index = undefined;
    throw erreur;
  });
  return index;
}

// « un prof seul dans l'espace » → [{ id: 3, score: 0.08 }, …], du plus proche au moins proche
// (score = avance sur le film médian)
export async function chercherFilms(question) {
  const films = await preparerRecherche();
  const q = await vecteur('query: ' + question);
  const motsQuestion = motsDe(question);
  const scores = films
    .map((film) => ({
      id: film.id,
      score:
        similarite(q, film.vecteur) +
        (motsQuestion.some((mot) => film.noms.has(mot)) ? BONUS_NOM : 0),
    }))
    .sort((a, b) => b.score - a.score);
  if (!scores.length) return [];
  const mediane = scores[Math.floor(scores.length / 2)].score;
  const meilleur = scores[0].score;
  return scores
    .filter(({ score }) => score - mediane >= AVANCE_MIN && score >= meilleur - ECART_MAX)
    .slice(0, MAX_RESULTATS)
    .map(({ id, score }) => ({ id, score: Math.round((score - mediane) * 1000) / 1000 }));
}
