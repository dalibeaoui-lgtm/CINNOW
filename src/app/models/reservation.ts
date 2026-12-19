import { LigneProduit } from './produit';

// Une réservation : une séance, des places et des snacks éventuels
export interface Reservation {
  id: number;
  seanceId: number;
  places: string[]; // ex. ["F7", "F8"]
  snacks: LigneProduit[];
  total: number; // en dinars (ce qui reste payé, après un remboursement)
  // Billets annulés par le cinéma (au guichet) : renvoyés par GET /api/comptes/moi
  placesAnnulees?: string[]; // places annulées, ex. ["F8"]
  rembourse?: number; // montant déjà remboursé, en dinars
  annulee?: boolean; // toutes les places ont été annulées : la réservation n'est plus valable
}
