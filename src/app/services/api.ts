import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { langueActive, t } from '../i18n/langue';
import { Actualite } from '../models/actualite';
import { AnnulationBillet, BilletGuichet, PeriodeBillets } from '../models/billet-guichet';
import { Avis } from '../models/avis';
import { Commande } from '../models/commande';
import { Film } from '../models/film';
import { Produit } from '../models/produit';
import { Reservation } from '../models/reservation';
import { Salle } from '../models/salle';
import { Seance } from '../models/seance';
import { Utilisateur } from '../models/utilisateur';
import { Tarif, VenteGuichet } from '../models/vente-guichet';

// Réponse du serveur à la connexion et à l'inscription
export interface Connexion {
  jeton: string;
  utilisateur: Utilisateur;
}

// « Mon compte » : le profil, les billets et les commandes du compte connecté
export interface MonCompte {
  utilisateur: Utilisateur;
  billets: Reservation[];
  commandes: Commande[];
}

// Adresse de l'API. En développement, « ng serve » redirige /api vers http://localhost:3000
// (voir proxy.conf.json), donc le site et l'API semblent être au même endroit.
const API = '/api';

// Toutes les requêtes vers le serveur CINNOW (dossier backend/).
// Chaque méthode renvoie une Promise : on peut l'utiliser avec « await ».
@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  // ---------- Lecture ----------
  films() {
    return firstValueFrom(this.http.get<Film[]>(`${API}/films`));
  }

  seances() {
    return firstValueFrom(this.http.get<Seance[]>(`${API}/seances`));
  }

  seance(id: number) {
    return firstValueFrom(this.http.get<Seance>(`${API}/seances/${id}`));
  }

  produits() {
    return firstValueFrom(this.http.get<Produit[]>(`${API}/produits`));
  }

  salle() {
    return firstValueFrom(this.http.get<Salle>(`${API}/salle`));
  }

  actualites() {
    return firstValueFrom(this.http.get<Actualite[]>(`${API}/actualites`));
  }

  avis() {
    return firstValueFrom(this.http.get<Avis[]>(`${API}/avis`));
  }

  // Recherche intelligente : les films dont le sens est proche de la description tapée
  // (« un prof seul dans l'espace ») — voir backend/recherche.js
  rechercher(question: string) {
    return firstValueFrom(
      this.http.get<{ id: number; score: number }[]>(`${API}/recherche`, {
        params: { q: question },
      }),
    );
  }

  // ---------- Écriture ----------
  // On envoie seulement les numéros (séance, produits) : le serveur vérifie tout et calcule le prix.
  creerReservation(demande: {
    seanceId: number;
    places: string[];
    snacks: { produitId: number; quantite: number }[];
  }) {
    return firstValueFrom(this.http.post<Reservation>(`${API}/reservations`, demande));
  }

  creerCommande(articles: { produitId: number; quantite: number }[]) {
    return firstValueFrom(this.http.post<Commande>(`${API}/commandes`, { articles }));
  }

  // Le nom de l'auteur est ajouté par le serveur, à partir du compte connecté
  publierAvis(
    avis: Pick<Avis, 'filmId' | 'billetId' | 'noteFilm' | 'noteService' | 'commentaire'>,
  ) {
    return firstValueFrom(this.http.post<Avis>(`${API}/avis`, avis));
  }

  // Guichet (personnel du cinéma) : vend des places au comptoir, avec le tarif de chaque place.
  // Le serveur vérifie que le compte est du personnel et calcule lui-même les prix.
  vendreAuGuichet(seanceId: number, places: { place: string; tarif: Tarif }[]) {
    return firstValueFrom(
      this.http.post<VenteGuichet>(`${API}/guichet/ventes`, { seanceId, places }),
    );
  }

  // Guichet : l'historique de tous les billets (en ligne et au comptoir) d'une période
  billetsGuichet(periode: PeriodeBillets) {
    return firstValueFrom(
      this.http.get<BilletGuichet[]>(`${API}/guichet/billets`, { params: { periode } }),
    );
  }

  // Guichet : annule un billet (une place). Le serveur libère la place et ajuste la réservation.
  annulerBillet(reservationId: number, place: string) {
    return firstValueFrom(
      this.http.delete<AnnulationBillet>(`${API}/guichet/billets/${reservationId}/${place}`),
    );
  }

  // ---------- Comptes ----------
  // Le jeton reçu est ensuite ajouté à chaque requête par l'intercepteur (services/jeton.ts)
  inscription(infos: { prenom: string; nom: string; email: string; motDePasse: string }) {
    return firstValueFrom(this.http.post<Connexion>(`${API}/comptes/inscription`, infos));
  }

  connexion(email: string, motDePasse: string) {
    return firstValueFrom(
      this.http.post<Connexion>(`${API}/comptes/connexion`, { email, motDePasse }),
    );
  }

  moi() {
    return firstValueFrom(this.http.get<MonCompte>(`${API}/comptes/moi`));
  }

  modifierProfil(utilisateur: Utilisateur) {
    return firstValueFrom(this.http.put<Utilisateur>(`${API}/comptes/moi`, utilisateur));
  }

  // ---------- Mise à jour et suppression ----------
  // Le serveur libère les places et renvoie le montant remboursé (refuse moins de 2 h avant la séance).
  // Annuler, modifier ou supprimer : le serveur vérifie avec le jeton que c'est bien le sien.
  annulerReservation(id: number) {
    return firstValueFrom(
      this.http.delete<{ annulee: number; rembourse: number }>(`${API}/reservations/${id}`),
    );
  }

  modifierAvis(id: number, modifications: Pick<Avis, 'noteFilm' | 'noteService' | 'commentaire'>) {
    return firstValueFrom(this.http.put<Avis>(`${API}/avis/${id}`, modifications));
  }

  supprimerAvis(id: number) {
    return firstValueFrom(this.http.delete<void>(`${API}/avis/${id}`));
  }

  // Formulaire de la page Contact
  envoyerMessage(message: { nom: string; email: string; sujet: string; message: string }) {
    return firstValueFrom(this.http.post<{ id: number }>(`${API}/messages`, message));
  }
}

// Message lisible (dans la langue choisie) à partir d'une erreur de requête.
// Les messages du serveur sont en français : on traduit ici les cas les plus courants.
export function messageErreur(erreur: unknown): string {
  if (erreur instanceof HttpErrorResponse) {
    if (erreur.status === 0 || erreur.status >= 502) return t('err.serveur');
    if (erreur.status === 401) return t('err.session'); // jeton expiré : déconnecté par l'intercepteur
    if (erreur.status === 409 && Array.isArray(erreur.error?.placesPrises)) {
      return t('err.placesPrises', { places: erreur.error.placesPrises.join(', ') });
    }
    if (erreur.error?.message && langueActive() === 'fr') return erreur.error.message;
  }
  return t('err.generique');
}
