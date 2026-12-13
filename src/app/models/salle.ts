// Plan d'une salle et prix d'une place (envoyés par le serveur : GET /api/salle)
export interface Salle {
  rangees: string[]; // ex. ["A", "B", …, "H"]
  placesParRangee: number;
  alleesApres: number[]; // une allée après ces numéros de place
  prixPlace: number; // en dinars : plein tarif (le seul en ligne)
  prixEtudiant: number; // tarifs réduits, au guichet seulement (sur justificatif)
  prixEnfant: number; // moins de 12 ans, séances avant 20 h
  maxPlaces: number; // par réservation
}
