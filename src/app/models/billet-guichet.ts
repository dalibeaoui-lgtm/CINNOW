import { Tarif } from './vente-guichet';

// Période affichée dans l'historique du guichet
export type PeriodeBillets = 'a-venir' | 'passees' | 'tout';

// Un billet de l'historique du guichet = une place d'une réservation (en ligne ou au comptoir),
// valable ou annulée,
// tel que renvoyé par le serveur (GET /api/guichet/billets)
export interface BilletGuichet {
  reservationId: number; // numéro de réservation (imprimé sur le billet)
  place: string; // ex. « E7 »
  tarif: Tarif;
  prix: number; // en dinars, calculé par le serveur
  seanceId: number;
  date: string; // AAAA-MM-JJ
  heure: string; // HH:MM
  salle: number;
  version: 'VF' | 'VO';
  filmId: number;
  titre: string;
  titreEn?: string | null;
  client: { prenom: string; nom: string; email: string } | null; // null : sans compte, ou au comptoir
  vendeur: string | null; // prénom de l'employé si la place a été vendue au comptoir
  venduLe: string; // date et heure de la vente (ISO)
  passee: boolean; // séance déjà commencée : le billet ne s'annule plus
  annuleLe: string | null; // date de l'annulation par le cinéma (ISO), null pour un billet valable
}

// Réponse du serveur après l'annulation d'un billet
export interface AnnulationBillet {
  annule: string; // la place libérée
  reservationId: number;
  reservationAnnulee: boolean; // c'était la dernière place : toute la réservation est annulée
  rembourse: number; // en dinars
}
