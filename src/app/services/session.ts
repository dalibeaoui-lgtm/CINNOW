import { Injectable, computed, effect, signal } from '@angular/core';
import { Utilisateur } from '../models/utilisateur';
import { ecrireStockage, lireStockage } from '../utils/stockage';

interface DonneesSession {
  jeton: string; // jeton de connexion (JWT) donné par le serveur
  utilisateur: Utilisateur;
}

const CLE = 'cinnow-session';

// Session du spectateur connecté : son jeton de connexion et son profil.
// Gardée dans le navigateur, pour rester connecté après un rechargement (le jeton expire après 7 jours).
// Séparée du service Compte : l'intercepteur (jeton.ts) peut ainsi lire le jeton à chaque requête.
@Injectable({ providedIn: 'root' })
export class Session {
  readonly donnees = signal<DonneesSession | null>(lireStockage<DonneesSession | null>(CLE, null));
  readonly jeton = computed(() => this.donnees()?.jeton ?? null);

  constructor() {
    effect(() => ecrireStockage(CLE, this.donnees()));
    // Ancien compte simulé, gardé dans le navigateur avant les vrais comptes : il ne sert plus
    try {
      localStorage.removeItem('cinnow-compte-v2');
    } catch {
      // stockage indisponible : rien à effacer
    }
  }

  ouvrir(jeton: string, utilisateur: Utilisateur): void {
    this.donnees.set({ jeton, utilisateur });
  }

  mettreAJour(utilisateur: Utilisateur): void {
    this.donnees.update((donnees) => (donnees ? { ...donnees, utilisateur } : null));
  }

  fermer(): void {
    this.donnees.set(null);
  }
}
