// Avis des spectateurs : lecture (pour tous), publication, modification et suppression (connecté).

import { Router } from 'express';
import { exigerConnexion } from '../auth.js';
import { requete, sansVides } from '../db.js';
import { estPassee } from '../seances.js';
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

// Un avis publié, s'il appartient bien au compte connecté (sinon répond 404 ou 403 et renvoie null).
// Les avis d'exemple n'appartiennent à aucun compte : personne ne peut les modifier.
async function avisDuProprietaire(req, res) {
  const id = Number(req.params.id);
  const [avis] = Number.isSafeInteger(id)
    ? await requete('select id, utilisateur_id as "utilisateurId" from avis where id = $1', [id])
    : [];
  if (!avis) {
    res.status(404).json({ message: 'Avis introuvable.' });
    return null;
  }
  if (avis.utilisateurId !== req.utilisateurId) {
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

// POST /api/avis  { filmId, billetId, noteFilm, noteService, commentaire }   (connecté)
// On ne note que ce qu'on a vu : le billet doit appartenir au compte, être pour ce film,
// et la séance doit avoir commencé. Le nom de l'auteur vient du compte (« Sarra M. »).
routeur.post('/', exigerConnexion, async (req, res) => {
  const { filmId, billetId, noteFilm, noteService, commentaire = '' } = req.body ?? {};
  const erreur = erreurNotes({ noteFilm, noteService, commentaire });
  if (erreur) return res.status(400).json({ message: erreur });

  const [billet] =
    Number.isSafeInteger(billetId) && Number.isInteger(filmId)
      ? await requete(
          `select s.film_id as "filmId", s.date, s.heure, u.prenom, u.nom
           from reservations r
           join seances s on s.id = r.seance_id
           join utilisateurs u on u.id = r.utilisateur_id
           where r.id = $1 and r.utilisateur_id = $2 and r.annulee_le is null`,
          [billetId, req.utilisateurId],
        )
      : [];
  if (!billet || billet.filmId !== filmId) {
    return res
      .status(403)
      .json({ message: 'Vous ne pouvez noter que les films vus avec vos billets.' });
  }
  if (!estPassee(billet)) {
    return res.status(403).json({ message: 'Vous pourrez noter ce film après la séance.' });
  }
  const auteur = billet.nom ? `${billet.prenom} ${billet.nom.charAt(0)}.` : billet.prenom;

  try {
    const [avis] = await requete(
      `insert into avis (film_id, billet_id, utilisateur_id, auteur, note_film, note_service,
                         commentaire)
       values ($1, $2, $3, $4, $5, $6, $7) returning ${COLONNES_AVIS}`,
      [filmId, billetId, req.utilisateurId, auteur, noteFilm, noteService, commentaire.trim()],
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

// PUT /api/avis/1795000000042  { noteFilm, noteService, commentaire } → avis mis à jour   (connecté)
routeur.put('/:id', exigerConnexion, async (req, res) => {
  const avis = await avisDuProprietaire(req, res);
  if (!avis) return;
  const { noteFilm, noteService, commentaire = '' } = req.body ?? {};
  const erreur = erreurNotes({ noteFilm, noteService, commentaire });
  if (erreur) return res.status(400).json({ message: erreur });

  const [aJour] = await requete(
    `update avis set note_film = $2, note_service = $3, commentaire = $4, modifie_le = aujourdhui()
     where id = $1 returning ${COLONNES_AVIS}`,
    [avis.id, noteFilm, noteService, commentaire.trim()],
  );
  res.json(sansVides(aJour));
});

// DELETE /api/avis/1795000000042   (connecté)
routeur.delete('/:id', exigerConnexion, async (req, res) => {
  const avis = await avisDuProprietaire(req, res);
  if (!avis) return;
  await requete('delete from avis where id = $1', [avis.id]);
  res.status(204).end();
});

export default routeur;
