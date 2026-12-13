// Guichet : vente de places au comptoir, par le personnel du cinéma.
//
// Un spectateur arrive sans réservation : l'employé choisit la séance et les places, indique le
// tarif de chaque place (plein, étudiant, moins de 12 ans, sur justificatif), encaisse et imprime
// les billets. Les places vendues sont enregistrées comme les réservations en ligne : elles
// apparaissent aussitôt comme prises sur le site, et ne peuvent pas être vendues deux fois.
//
// Toutes les routes demandent un compte du personnel (e-mail en @cinnow.com, voir auth.js).

import { Router } from 'express';
import { exigerPersonnel } from '../auth.js';
import { transaction } from '../db.js';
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

export default routeur;
