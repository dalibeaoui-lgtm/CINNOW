// Réservations de places et commandes de la boutique.
//
// Le navigateur envoie seulement CE QU'IL VEUT (séance, places, produits et quantités).
// Le serveur vérifie que c'est possible et calcule lui-même le prix : impossible de payer
// 1 DT en modifiant la page, ni de réserver une place déjà prise.
//
// Chaque achat est enregistré dans une TRANSACTION (tout ou rien) : une réservation, ses places et
// ses snacks sont enregistrés ensemble, ou pas du tout si une étape échoue.
//
// Acheter est ouvert à tous. Si le visiteur est connecté (jeton JWT), l'achat est relié à son compte
// et apparaît dans « Mon compte ». Annuler une réservation demande d'être connecté à ce compte.

import { Router } from 'express';
import { exigerConnexion, refuserJetonInvalide } from '../auth.js';
import { requete, transaction } from '../db.js';
import { estPassee, trouverSeance } from '../seances.js';
import { lireSalle } from './catalogue.js';

const routeur = Router();

// Code d'erreur de PostgreSQL quand une valeur unique existe déjà (ici : une place déjà vendue)
export const DEJA_EXISTANT = '23505';

// [{ produitId: 2, quantite: 1 }] → [{ produit: {…}, quantite: 1 }], ou un message d'erreur
export async function lireArticles(articles, categoriesPermises) {
  if (!Array.isArray(articles)) return { erreur: 'La liste des articles est invalide.' };
  const ids = articles.map((a) => a?.produitId).filter(Number.isInteger);
  const produits = await requete(
    `select id, nom, description, prix, categorie, image, traductions
     from produits where id = any($1::int[])`,
    [ids],
  );
  const lignes = [];

  for (const { produitId, quantite } of articles) {
    const produit = produits.find((p) => p.id === produitId);
    if (!produit || (categoriesPermises && !categoriesPermises.includes(produit.categorie))) {
      return { erreur: `Le produit n° ${produitId} n’est pas disponible.` };
    }
    if (!Number.isInteger(quantite) || quantite < 1 || quantite > 10) {
      return { erreur: `Quantité invalide pour « ${produit.nom} » (1 à 10).` };
    }
    if (lignes.some((l) => l.produit.id === produitId)) {
      return { erreur: `« ${produit.nom} » apparaît deux fois.` };
    }
    lignes.push({ produit, quantite });
  }
  return { lignes };
}

export const totalArticles = (lignes) =>
  lignes.reduce((somme, l) => somme + l.produit.prix * l.quantite, 0);

export const messagePlacesPrises = (places) =>
  places.length > 1
    ? `Désolé, les places ${places.join(', ')} viennent d’être réservées par quelqu’un d’autre.`
    : `Désolé, la place ${places[0]} vient d’être réservée par quelqu’un d’autre.`;

// Vérifie les places demandées pour une séance (en ligne et au guichet).
// Renvoie null si tout va bien, sinon { statut, corps } : la réponse d'erreur à envoyer.
export function erreurPlaces(salle, seance, places) {
  if (!Array.isArray(places) || places.length === 0 || places.length > salle.maxPlaces) {
    return { statut: 400, corps: { message: `Choisissez entre 1 et ${salle.maxPlaces} places.` } };
  }
  if (new Set(places).size !== places.length) {
    return { statut: 400, corps: { message: 'Une même place est demandée deux fois.' } };
  }

  // Chaque place doit exister dans la salle : une rangée connue (A…H) et un numéro (1…14)
  const existe = (place) =>
    typeof place === 'string' &&
    salle.rangees.includes(place[0]) &&
    Number(place.slice(1)) >= 1 &&
    Number(place.slice(1)) <= salle.placesParRangee &&
    String(Number(place.slice(1))) === place.slice(1);
  const inconnues = places.filter((p) => !existe(p));
  if (inconnues.length) {
    return { statut: 400, corps: { message: `Places inconnues : ${inconnues.join(', ')}.` } };
  }

  // Vérification rapide, pour un message clair dans le cas courant
  const dejaPrises = places.filter((p) => seance.placesOccupees.includes(p));
  if (dejaPrises.length) {
    return {
      statut: 409,
      corps: { message: messagePlacesPrises(dejaPrises), placesPrises: dejaPrises },
    };
  }
  return null;
}

// Une place a été prise par quelqu'un d'autre pendant l'enregistrement : la base a refusé
// (erreur 23505). On répond 409 en disant lesquelles.
export async function repondrePlacesPrises(res, seanceId, places) {
  const prises = (
    await requete(
      'select place from places_reservees where seance_id = $1 and place = any($2::text[])',
      [seanceId, places],
    )
  ).map((p) => p.place);
  res.status(409).json({ message: messagePlacesPrises(prises), placesPrises: prises });
}

// Enregistre une réservation, ses places et ses snacks, dans une transaction déjà ouverte (client).
// Utilisée par la route ci-dessous, par le guichet et par installer.js (compte de démonstration).
// LA protection importante : la clé unique (séance, place) de la table places_reservees. Si quelqu'un
// a pris une de ces places entre-temps (même à la même seconde), la base refuse (erreur 23505)
// et toute la transaction est annulée.
// tarifs : le tarif de chaque place, dans le même ordre (au guichet) ; en ligne, tout au plein tarif.
// vendeurId : le compte du personnel qui a vendu les places (au guichet).
export async function enregistrerReservation(
  client,
  {
    seanceId,
    places,
    lignes = [],
    total,
    utilisateurId = null,
    tarifs = places.map(() => 'plein'),
    vendeurId = null,
  },
) {
  const {
    rows: [reservation],
  } = await client.query(
    `insert into reservations (seance_id, total, utilisateur_id, vendeur_id)
     values ($1, $2, $3, $4) returning id`,
    [seanceId, total, utilisateurId, vendeurId],
  );
  // Les deux unnest avancent ensemble : 1re place avec 1er tarif, 2e avec 2e…
  await client.query(
    `insert into places_reservees (seance_id, place, reservation_id, tarif)
     select $1, unnest($2::text[]), $3, unnest($4::text[])`,
    [seanceId, places, reservation.id, tarifs],
  );
  for (const { produit, quantite } of lignes) {
    await client.query(
      `insert into reservation_snacks (reservation_id, produit_id, quantite, prix_unitaire)
       values ($1, $2, $3, $4)`,
      [reservation.id, produit.id, quantite, produit.prix],
    );
  }
  return reservation.id;
}

// POST /api/reservations  { seanceId, places: ["F7", "F8"], snacks: [{ produitId, quantite }] }
routeur.post('/reservations', refuserJetonInvalide, async (req, res) => {
  const { seanceId, places, snacks = [] } = req.body ?? {};
  const salle = await lireSalle();

  const seance = await trouverSeance(seanceId);
  if (!seance) return res.status(404).json({ message: 'Séance introuvable.' });
  if (estPassee(seance)) return res.status(410).json({ message: 'Cette séance a déjà commencé.' });

  const probleme = erreurPlaces(salle, seance, places);
  if (probleme) return res.status(probleme.statut).json(probleme.corps);

  // Snacks de la réservation + panier de la boutique (posters compris), payés avec les places
  const { lignes, erreur } = await lireArticles(snacks);
  if (erreur) return res.status(400).json({ message: erreur });
  const total = places.length * salle.prixPlace + totalArticles(lignes);

  try {
    const id = await transaction((client) =>
      enregistrerReservation(client, {
        seanceId,
        places,
        lignes,
        total,
        utilisateurId: req.utilisateurId,
      }),
    );
    res.status(201).json({ id, seanceId, places, snacks: lignes, total });
  } catch (erreurBase) {
    if (erreurBase.code !== DEJA_EXISTANT) throw erreurBase;
    await repondrePlacesPrises(res, seanceId, places);
  }
});

// DELETE /api/reservations/1794572173278 → annule la réservation : ses places redeviennent libres.
// Possible jusqu'à 2 h avant la séance (règle affichée sur le site : confirmation, FAQ),
// et seulement pour SES réservations : il faut être connecté au compte qui a réservé.
const DELAI_ANNULATION_MS = 2 * 60 * 60 * 1000;

routeur.delete('/reservations/:id', exigerConnexion, async (req, res) => {
  const id = Number(req.params.id);
  // La réservation d'un autre compte est « introuvable » : on ne révèle pas qu'elle existe
  const [reservation] = Number.isSafeInteger(id)
    ? await requete(
        `select r.id, r.total, r.annulee_le, s.date, s.heure
         from reservations r join seances s on s.id = r.seance_id
         where r.id = $1 and r.utilisateur_id = $2`,
        [id, req.utilisateurId],
      )
    : [];
  if (!reservation) return res.status(404).json({ message: 'Réservation introuvable.' });
  if (reservation.annulee_le) {
    return res.status(409).json({ message: 'Cette réservation a déjà été annulée par le cinéma.' });
  }

  // new Date('2026-11-20T15:00') : date et heure locales du serveur
  if (new Date(`${reservation.date}T${reservation.heure}`) - Date.now() < DELAI_ANNULATION_MS) {
    return res
      .status(409)
      .json({ message: 'Trop tard : une réservation s’annule au plus tard 2 h avant la séance.' });
  }

  // « on delete cascade » : ses places et ses snacks sont supprimés avec elle
  await requete('delete from reservations where id = $1', [reservation.id]);
  res.json({ annulee: reservation.id, rembourse: reservation.total });
});

// POST /api/commandes  { articles: [{ produitId, quantite }] }
routeur.post('/commandes', refuserJetonInvalide, async (req, res) => {
  const { lignes, erreur } = await lireArticles(req.body?.articles);
  if (erreur) return res.status(400).json({ message: erreur });
  if (!lignes.length) return res.status(400).json({ message: 'Le panier est vide.' });
  const total = totalArticles(lignes);

  const commande = await transaction(async (client) => {
    const {
      rows: [ligne],
    } = await client.query(
      'insert into commandes (total, utilisateur_id) values ($1, $2) returning id, date',
      [total, req.utilisateurId],
    );
    for (const { produit, quantite } of lignes) {
      await client.query(
        `insert into commande_articles (commande_id, produit_id, quantite, prix_unitaire)
         values ($1, $2, $3, $4)`,
        [ligne.id, produit.id, quantite, produit.prix],
      );
    }
    return ligne;
  });
  res.status(201).json({ id: commande.id, articles: lignes, total, date: commande.date });
});

export default routeur;
