// Tarif d'une place vendue au guichet (sur justificatif pour les tarifs réduits)
export type Tarif = 'plein' | 'etudiant' | 'enfant';

// Une vente au guichet, telle que renvoyée par le serveur (POST /api/guichet/ventes)
export interface VenteGuichet {
  id: number; // numéro de la réservation (imprimé sur les billets)
  seanceId: number;
  places: { place: string; tarif: Tarif; prix: number }[]; // prix calculés par le serveur
  total: number; // en dinars, à encaisser
}
