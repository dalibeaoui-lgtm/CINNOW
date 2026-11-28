// Avis des spectateurs : lecture, publication, modification et suppression.

import { Router } from 'express';
import { requete, sansVides } from '../db.js';
import { entier } from './catalogue.js';

const routeur = Router();

const estUneNote = (n) => Number.isInteger(n) && n >= 1 && n <= 5;
const DEJA_EXISTANT = '23505'; // code PostgreSQL : valeur unique déjà présente (billet déjà noté)

// Une ligne de la table « avis » → l'objet Avis du site
const COLONNES_AVIS = `id, film_id as "filmId", billet_id as "billetId", auteur,
  note_film as "noteFilm", note_service as "noteService", commentaire, date,
  modifie_le as "modifieLe"`;

// Vérifie les notes et le commentaire (publication et modification). Renvoie un message d'erreur ou null.
function erreurNotes({ noteFilm, noteService, commentaire }) {
  if (!estUneNote(noteFilm) || !estUneNote(noteService))
    return 'Les notes doivent être des nombres entiers de 1 à 5.';
  if (typeof commentaire !== 'string' || commentaire.length > 400)
    return 'Le commentaire fait 400 caractères maximum.';
  return null;
}

// Un avis publié sur le site, s'il appartient bien à celui qui le demande.
// La « preuve » est le numéro du billet de la séance notée, que seul son propriétaire connaît
// (il est gardé dans son compte). Les avis d'exemple n'ont pas de billet : personne ne peut les modifier.
async function avisDuProprietaire(req, res) {
  const id = Number(req.params.id);
  const [avis] = Number.isSafeInteger(id)
    ? await requete(`select ${COLONNES_AVIS} from avis where id = $1`, [id])
    : [];
  if (!avis) {
    res.status(404).json({ message: 'Avis introuvable.' });
    return null;
  }
  if (avis.billetId === null || avis.billetId !== req.body?.billetId) {
    res.status(403).json({ message: 'Vous ne pouvez modifier que vos propres avis.' });
    return null;
  }
  return avis;
}

// GET /api/avis          → tous les avis (les plus récents d'abord)
// GET /api/avis?filmId=3 → les avis d'un film
routeur.get('/', async (req, res) => {
  const avis = await requete(
    `select ${COLONNES_AVIS} from avis where ($1::int is null or film_id = $1)
     order by date desc, id desc`,
    [entier(req.query.filmId)],
  );
  res.json(avis.map(sansVides));
});

// POST /api/avis  { filmId, billetId?, auteur, noteFilm, noteService, commentaire }
routeur.post('/', async (req, res) => {
  const { filmId, billetId, auteur, noteFilm, noteService, commentaire = '' } = req.body ?? {};

  // Le serveur vérifie tout : on ne fait jamais confiance à ce qu'envoie le navigateur
  const [film] = Number.isInteger(filmId)
    ? await requete('select id from films where id = $1', [filmId])
    : [];
  if (!film) return res.status(400).json({ message: 'Ce film n’existe pas.' });
  const erreur = erreurNotes({ noteFilm, noteService, commentaire });
  if (erreur) return res.status(400).json({ message: erreur });
  if (typeof auteur !== 'string' || !auteur.trim() || auteur.length > 60) {
    return res
      .status(400)
      .json({ message: 'Le nom de l’auteur est obligatoire (60 caractères maximum).' });
  }
  if (billetId !== undefined && !Number.isSafeInteger(billetId)) {
    return res.status(400).json({ message: 'Numéro de billet invalide.' });
  }

  try {
    const [avis] = await requete(
      `insert into avis (film_id, billet_id, auteur, note_film, note_service, commentaire)
       values ($1, $2, $3, $4, $5, $6) returning ${COLONNES_AVIS}`,
      [filmId, billetId ?? null, auteur.trim(), noteFilm, noteService, commentaire.trim()],
    );
    res.status(201).json(sansVides(avis));
  } catch (erreurBase) {
    // Le billet a déjà servi à noter cette séance (colonne billet_id unique)
    if (erreurBase.code === DEJA_EXISTANT) {
      return res.status(409).json({ message: 'Cette séance a déjà été notée.' });
    }
    throw erreurBase;
  }
});

// PUT /api/avis/1794572173278  { billetId, noteFilm, noteService, commentaire } → avis mis à jour
routeur.put('/:id', async (req, res) => {
  const avis = await avisDuProprietaire(req, res);
  if (!avis) return;
  const { noteFilm, noteService, commentaire = '' } = req.body;
  const erreur = erreurNotes({ noteFilm, noteService, commentaire });
  if (erreur) return res.status(400).json({ message: erreur });

  const [aJour] = await requete(
    `update avis set note_film = $2, note_service = $3, commentaire = $4, modifie_le = aujourdhui()
     where id = $1 returning ${COLONNES_AVIS}`,
    [avis.id, noteFilm, noteService, commentaire.trim()],
  );
  res.json(sansVides(aJour));
});

// DELETE /api/avis/1794572173278  { billetId }
routeur.delete('/:id', async (req, res) => {
  const avis = await avisDuProprietaire(req, res);
  if (!avis) return;
  await requete('delete from avis where id = $1', [avis.id]);
  res.status(204).end();
});

export default routeur;
