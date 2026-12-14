// Lecture du catalogue : films, séances, produits de la boutique, actualités, plan de salle.
// Tout vient de la base PostgreSQL ; les réponses gardent le format attendu par le site.

import { Router } from 'express';
import { requete, sansVides } from '../db.js';
import { EN_SALLE, toutesLesSeances, trouverSeance } from '../seances.js';

const routeur = Router();

// Une ligne de la table « films » → l'objet Film du site (noms en camelCase, champs vides retirés)
// Le statut envoyé tient compte de la date du jour : un film sorti est « à l'affiche » (voir EN_SALLE).
const COLONNES_FILM = `id, titre, realisateur, duree, genre, synopsis, affiche, photo,
  bande_annonce as "bandeAnnonce", note,
  case when ${EN_SALLE} then 'a-l-affiche' else statut end as statut,
  a_la_une as "aLaUne", date_sortie as "dateSortie",
  acteurs, mots_cles as "motsCles", traductions`;

// « aLaUne: false » est retiré, comme dans films.json (seuls les films à la une ont ce champ)
const versFilm = (ligne) => sansVides({ ...ligne, aLaUne: ligne.aLaUne || null });

// GET /api/films
routeur.get('/films', async (req, res) => {
  const films = await requete(`select ${COLONNES_FILM} from films order by id`);
  res.json(films.map(versFilm));
});

// GET /api/films/3
routeur.get('/films/:id', async (req, res) => {
  const [film] = await requete(`select ${COLONNES_FILM} from films where id = $1`, [
    entier(req.params.id),
  ]);
  if (!film) return res.status(404).json({ message: 'Film introuvable.' });
  res.json(versFilm(film));
});

// GET /api/seances          → toutes les séances
// GET /api/seances?filmId=3 → les séances d'un film
routeur.get('/seances', async (req, res) => {
  res.json(await toutesLesSeances(entier(req.query.filmId)));
});

// GET /api/seances/1202611131400 → une séance, avec ses places occupées à la seconde près
routeur.get('/seances/:id', async (req, res) => {
  const seance = await trouverSeance(Number(req.params.id));
  if (!seance) return res.status(404).json({ message: 'Séance introuvable.' });
  res.json(seance);
});

// GET /api/produits
routeur.get('/produits', async (req, res) => {
  res.json(
    await requete(
      `select id, nom, description, prix, categorie, image, traductions from produits order by id`,
    ),
  );
});

// Une ligne de la table « actualites » → l'objet Actualite du site
const COLONNES_ARTICLE = `id, categorie, date, a_la_une as "aLaUne", titre, chapo, paragraphes,
  image, film_id as "filmId", traductions`;
const versArticle = (ligne) => sansVides({ ...ligne, aLaUne: ligne.aLaUne || null });

// GET /api/actualites → les articles, du plus récent au plus ancien
routeur.get('/actualites', async (req, res) => {
  const articles = await requete(`select ${COLONNES_ARTICLE} from actualites order by date desc`);
  res.json(articles.map(versArticle));
});

// GET /api/actualites/2 → un article
routeur.get('/actualites/:id', async (req, res) => {
  const [article] = await requete(`select ${COLONNES_ARTICLE} from actualites where id = $1`, [
    entier(req.params.id),
  ]);
  if (!article) return res.status(404).json({ message: 'Article introuvable.' });
  res.json(versArticle(article));
});

// GET /api/salle → rangées, places par rangée, allées, prix d'une place (plein tarif en ligne,
// tarifs réduits au guichet)
routeur.get('/salle', async (req, res) => {
  res.json(await lireSalle());
});

export async function lireSalle() {
  const [salle] = await requete(
    `select rangees, places_par_rangee as "placesParRangee", allees_apres as "alleesApres",
            prix_place as "prixPlace", prix_etudiant as "prixEtudiant",
            prix_enfant as "prixEnfant", max_places as "maxPlaces"
     from salle where id = 1`,
  );
  return salle;
}

// « 3 » → 3 ; « abc », « 3.5 » ou un nombre trop grand → null (la requête ne trouvera rien)
export function entier(valeur) {
  const n = Number(valeur);
  return Number.isInteger(n) && Math.abs(n) <= 2_147_483_647 ? n : null;
}

export default routeur;
