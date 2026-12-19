// Guichet : vente de places au comptoir, par le personnel du cinéma.
//
// Un spectateur arrive sans réservation : l'employé choisit la séance et les places, indique le
// tarif de chaque place (plein, étudiant, moins de 12 ans, sur justificatif), encaisse et imprime
// les billets. Les places vendues sont enregistrées comme les réservations en ligne : elles
// apparaissent aussitôt comme prises sur le site, et ne peuvent pas être vendues deux fois.
//
// L'historique liste tous les billets (en ligne et au comptoir) ; l'employé peut en annuler un.
//
// Toutes les routes demandent un compte du personnel (e-mail en @cinnow.com, voir auth.js).

import { Router } from 'express';
import { exigerPersonnel } from '../auth.js';
import { requete, transaction } from '../db.js';
import { estPassee, trouverSeance } from '../seances.js';
import {
  DEJA_EXISTANT,
  enregistrerReservation,
  erreurPlaces,
  repondrePlacesPrises,
} from './achats.js';
import { lireSalle } from './catalogue.js';

const routeur = Router();
routeur.use(exigerPersonnel);

const TARIFS = ['plein', 'etudiant', 'enfant'];
// Tarif « moins de 12 ans » : séances qui commencent avant 20 h (voir la page À propos)
const HEURE_LIMITE_ENFANT = '20:00';

// Prix d'une place selon son tarif, d'après la salle (backend/donnees/salle.json)
const prixDuTarif = (salle, tarif) =>
  ({ plein: salle.prixPlace, etudiant: salle.prixEtudiant, enfant: salle.prixEnfant })[tarif];

// POST /api/guichet/ventes  { seanceId, places: [{ place: "F7", tarif: "etudiant" }, …] }
// → 201 { id, seanceId, places: [{ place, tarif, prix }], total }
routeur.post('/ventes', async (req, res) => {
  const { seanceId, places: demandees } = req.body ?? {};
  const salle = await lireSalle();

  const seance = await trouverSeance(seanceId);
  if (!seance) return res.status(404).json({ message: 'Séance introuvable.' });
  if (estPassee(seance)) return res.status(410).json({ message: 'Cette séance a déjà commencé.' });

  if (!Array.isArray(demandees)) {
    return res.status(400).json({ message: 'La liste des places est invalide.' });
  }
  const places = demandees.map((p) => p?.place);
  const probleme = erreurPlaces(salle, seance, places);
  if (probleme) return res.status(probleme.statut).json(probleme.corps);

  const tarifs = demandees.map((p) => p.tarif);
  if (!tarifs.every((tarif) => TARIFS.includes(tarif))) {
    return res.status(400).json({ message: 'Tarif inconnu (plein, etudiant ou enfant).' });
  }
  if (tarifs.includes('enfant') && seance.heure >= HEURE_LIMITE_ENFANT) {
    return res
      .status(400)
      .json({ message: 'Le tarif moins de 12 ans vaut seulement pour les séances avant 20 h.' });
  }

  // Le serveur calcule lui-même le prix de chaque place
  const lignes = demandees.map(({ place, tarif }) => ({
    place,
    tarif,
    prix: prixDuTarif(salle, tarif),
  }));
  const total = lignes.reduce((somme, l) => somme + l.prix, 0);

  try {
    const id = await transaction((client) =>
      enregistrerReservation(client, {
        seanceId,
        places,
        tarifs,
        total,
        vendeurId: req.utilisateurId,
      }),
    );
    res.status(201).json({ id, seanceId, places: lignes, total });
  } catch (erreurBase) {
    if (erreurBase.code !== DEJA_EXISTANT) throw erreurBase;
    await repondrePlacesPrises(res, seanceId, places);
  }
});

// ---------- Historique des billets ----------
// Un billet = une place d'une réservation (en ligne ou au comptoir), vendue ou annulée.

// Séance commencée ou pas, avec l'heure de Tunis (comme aujourdhui() dans schema.sql)
const SEANCE_A_VENIR = `(s.date > aujourdhui() or (s.date = aujourdhui()
  and s.heure > to_char(now() at time zone 'Africa/Tunis', 'HH24:MI')))`;
const PERIODES = {
  'a-venir': { filtre: SEANCE_A_VENIR, ordre: 's.date, s.heure, s.salle, b.place' },
  passees: { filtre: `not ${SEANCE_A_VENIR}`, ordre: 's.date desc, s.heure desc, b.place' },
  tout: { filtre: 'true', ordre: 's.date desc, s.heure desc, b.place' },
};
const MAX_BILLETS = 1000;

// GET /api/guichet/billets?periode=a-venir|passees|tout
// → [{ reservationId, place, tarif, prix, seanceId, date, heure, salle, version, filmId, titre,
//      titreEn, client: { prenom, nom, email } | null, vendeur, venduLe, passee, annuleLe }]
// annuleLe : date de l'annulation par le cinéma (null pour un billet valable).
// La recherche (nom, film, salle, place) se fait ensuite sur la page : elle est instantanée.
routeur.get('/billets', async (req, res) => {
  const periode = PERIODES[req.query.periode] ?? PERIODES['a-venir'];
  const salle = await lireSalle();
  const lignes = await requete(
    `select r.id as "reservationId", b.place, b.tarif, b.prix_rembourse, s.id as "seanceId",
            s.date, s.heure, s.salle, s.version,
            f.id as "filmId", f.titre, f.traductions -> 'en' ->> 'titre' as "titreEn",
            u.prenom, u.nom, u.email, v.prenom as vendeur, r.cree_le as "venduLe",
            not ${SEANCE_A_VENIR} as passee, b.annule_le as "annuleLe"
     from (select reservation_id, place, tarif, null::numeric as prix_rembourse,
                  null::timestamptz as annule_le
           from places_reservees
           union all
           select reservation_id, place, tarif, prix, annule_le from places_annulees) b
     join reservations r on r.id = b.reservation_id
     join seances s on s.id = r.seance_id
     join films f on f.id = s.film_id
     left join utilisateurs u on u.id = r.utilisateur_id
     left join utilisateurs v on v.id = r.vendeur_id
     where ${periode.filtre}
     order by ${periode.ordre}
     limit ${MAX_BILLETS}`,
  );
  res.json(
    lignes.map(({ prenom, nom, email, prix_rembourse, ...billet }) => ({
      ...billet,
      prix: prix_rembourse ?? prixDuTarif(salle, billet.tarif), // annulé : le prix remboursé
      client: email ? { prenom, nom, email } : null, // null : acheté sans compte, ou au comptoir
    })),
  );
});

// DELETE /api/guichet/billets/:reservationId/:place → annule ce billet (cette place).
// La place redevient libre, et le billet est gardé dans places_annulees : le spectateur le voit
// « Annulé par le cinéma » dans son compte. Si c'était la dernière place, toute la réservation
// est annulée (snacks compris, remboursés aussi). Une séance déjà commencée ne s'annule plus.
// → { annule, reservationId, reservationAnnulee, rembourse }
routeur.delete('/billets/:reservationId/:place', async (req, res) => {
  const reservationId = Number(req.params.reservationId);
  const place = String(req.params.place).toUpperCase();
  const [billet] = Number.isSafeInteger(reservationId)
    ? await requete(
        `select p.tarif, s.date, s.heure
         from places_reservees p
         join reservations r on r.id = p.reservation_id
         join seances s on s.id = p.seance_id
         where p.reservation_id = $1 and p.place = $2`,
        [reservationId, place],
      )
    : [];
  if (!billet) return res.status(404).json({ message: 'Billet introuvable.' });
  if (estPassee(billet)) {
    return res
      .status(410)
      .json({ message: 'Cette séance a déjà commencé : le billet ne peut plus être annulé.' });
  }

  const prix = prixDuTarif(await lireSalle(), billet.tarif);
  const resultat = await transaction(async (client) => {
    // La place redevient libre…
    const { rowCount } = await client.query(
      'delete from places_reservees where reservation_id = $1 and place = $2',
      [reservationId, place],
    );
    if (rowCount === 0) return null; // annulée à l'instant par un autre poste
    const {
      rows: [{ restantes }],
    } = await client.query(
      'select count(*)::int as restantes from places_reservees where reservation_id = $1',
      [reservationId],
    );
    // Dernière place : on rembourse tout ce qui reste (snacks compris) et la réservation est annulée
    const {
      rows: [{ rembourse }],
    } =
      restantes === 0
        ? await client.query(
            `update reservations r set rembourse = r.rembourse + r.total, total = 0,
               annulee_le = now()
             from reservations avant where r.id = $1 and avant.id = r.id
             returning avant.total as rembourse`,
            [reservationId],
          )
        : await client.query(
            `update reservations r set total = greatest(r.total - $2, 0),
               rembourse = r.rembourse + least($2, r.total)
             from reservations avant where r.id = $1 and avant.id = r.id
             returning least($2, avant.total) as rembourse`,
            [reservationId, prix],
          );
    // …et le billet est gardé, pour l'historique et pour « Mon compte »
    await client.query(
      `insert into places_annulees (reservation_id, place, tarif, prix, annule_par)
       values ($1, $2, $3, $4, $5)`,
      [reservationId, place, billet.tarif, prix, req.utilisateurId],
    );
    return { reservationAnnulee: restantes === 0, rembourse };
  });
  if (!resultat) return res.status(404).json({ message: 'Billet introuvable.' });
  res.json({ annule: place, reservationId, ...resultat });
});

export default routeur;
