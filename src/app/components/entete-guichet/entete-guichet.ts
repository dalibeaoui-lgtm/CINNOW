import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { infosLangue, langueActive } from '../../i18n/langue';
import { Traduction } from '../../i18n/traduire.pipe';
import { Compte } from '../../services/compte';
import { formaterDate } from '../../utils/formats';

// Barre du haut des pages du guichet (à la place du menu public) : logo, « Guichet », liens Vente /
// Historique,
// date et heure, employé connecté, langue et déconnexion. Elle n'est pas imprimée avec les billets.
@Component({
  selector: 'app-entete-guichet',
  imports: [RouterLink, RouterLinkActive, Traduction],
  templateUrl: './entete-guichet.html',
  styleUrl: './entete-guichet.scss',
})
export class EnteteGuichet {
  private readonly compte = inject(Compte);
  private readonly router = inject(Router);

  // « Accueil C. »
  protected readonly employe = computed(() => {
    const u = this.compte.utilisateur();
    return u ? `${u.prenom}${u.nom ? ` ${u.nom[0]}.` : ''}` : '';
  });

  // Horloge : l'employé voit l'heure d'un coup d'œil (mise à jour toutes les 15 s)
  private readonly maintenant = signal(new Date());
  protected readonly date = computed(() => {
    langueActive(); // recalculée aussi quand la langue change
    return formaterDate(this.maintenant(), { weekday: 'long', day: 'numeric', month: 'long' });
  });
  protected readonly heure = computed(() => this.maintenant().toTimeString().slice(0, 5));

  constructor() {
    const minuteur = setInterval(() => this.maintenant.set(new Date()), 15_000);
    inject(DestroyRef).onDestroy(() => clearInterval(minuteur));
  }

  protected readonly langue = langueActive;
  protected readonly nomLangue = computed(() => infosLangue().nom);

  protected changerLangue(): void {
    langueActive.set(langueActive() === 'fr' ? 'en' : 'fr');
  }

  protected deconnecter(): void {
    this.compte.deconnexion();
    this.router.navigate(['/mon-compte']);
  }
}
