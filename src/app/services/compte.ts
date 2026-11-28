import { Injectable, computed, inject, signal } from '@angular/core';
import { Commande } from '../models/commande';
import { Reservation } from '../models/reservation';
import { Utilisateur } from '../models/utilisateur';
import { Api } from './api';
import { Session } from './session';

// Compte du spectateur : connexion, profil, billets et commandes.
// Tout est gardé par le serveur (base de données) : on retrouve son compte sur n'importe quel
// appareil. Le mot de passe est vérifié par le serveur (bcrypt), qui renvoie un jeton (JWT).
@Injectable({ providedIn: 'root' })
export class Compte {
  private readonly api = inject(Api);
  private readonly session = inject(Session);

  readonly utilisateur = computed(() => this.session.donnees()?.utilisateur ?? null);

  private readonly mesBillets = signal<Reservation[]>([]);
  private readonly mesCommandes = signal<Commande[]>([]);
  readonly billets = computed(() => (this.utilisateur() ? this.mesBillets() : []));
  readonly commandes = computed(() => (this.utilisateur() ? this.mesCommandes() : []));

  // Au démarrage du site et après la connexion : profil, billets et commandes depuis le serveur
  async charger(): Promise<void> {
    if (!this.session.jeton()) return;
    try {
      const { utilisateur, billets, commandes } = await this.api.moi();
      this.session.mettreAJour(utilisateur);
      this.mesBillets.set(billets);
      this.mesCommandes.set(commandes);
    } catch {
      // Jeton expiré : l'intercepteur a déjà déconnecté. Serveur arrêté : on réessaiera plus tard.
    }
  }

  // Les deux lancent une erreur si le serveur refuse (mot de passe faux, e-mail déjà utilisé…)
  async connexion(email: string, motDePasse: string): Promise<void> {
    const { jeton, utilisateur } = await this.api.connexion(email, motDePasse);
    this.session.ouvrir(jeton, utilisateur);
    await this.charger();
  }

  async inscription(infos: {
    prenom: string;
    nom: string;
    email: string;
    motDePasse: string;
  }): Promise<void> {
    const { jeton, utilisateur } = await this.api.inscription(infos);
    this.session.ouvrir(jeton, utilisateur);
    this.mesBillets.set([]);
    this.mesCommandes.set([]);
  }

  deconnexion(): void {
    this.session.fermer();
    this.mesBillets.set([]);
    this.mesCommandes.set([]);
  }

  async modifierProfil(utilisateur: Utilisateur): Promise<void> {
    this.session.mettreAJour(await this.api.modifierProfil(utilisateur));
  }

  // Après le paiement : le serveur a déjà relié le billet au compte, on l'affiche tout de suite
  ajouterBillet(billet: Reservation): void {
    if (this.utilisateur()) this.mesBillets.update((billets) => [billet, ...billets]);
  }

  // Réservation annulée : le billet disparaît de « Mes billets »
  retirerBillet(id: number): void {
    this.mesBillets.update((billets) => billets.filter((b) => b.id !== id));
  }

  // Après le paiement d'une commande de la boutique : la range dans « Mes commandes »
  ajouterCommande(commande: Commande): void {
    if (this.utilisateur()) this.mesCommandes.update((commandes) => [commande, ...commandes]);
  }
}
