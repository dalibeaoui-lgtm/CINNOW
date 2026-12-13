import { Component, ElementRef, effect, inject, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationStart, Router } from '@angular/router';
import { filter } from 'rxjs';
import { Traduction } from '../../i18n/traduire.pipe';
import { Produit } from '../../models/produit';
import { Catalogue } from '../../services/catalogue';
import { Panier } from '../../services/panier';
import { formaterPrix } from '../../utils/formats';

// Panier de la boutique, dans un panneau qui glisse depuis la droite.
// Il est posé une seule fois dans app.html : « Panier (2) » du menu l'ouvre sur la page en cours.
@Component({
  selector: 'app-tiroir-panier',
  imports: [Traduction],
  templateUrl: './tiroir-panier.html',
  styleUrl: './tiroir-panier.scss',
  host: { '(document:keydown.escape)': 'lePanier.fermer()' },
})
export class TiroirPanier {
  protected readonly lePanier = inject(Panier);
  private readonly catalogue = inject(Catalogue);
  private readonly router = inject(Router);

  private readonly boutonFermer = viewChild<ElementRef<HTMLButtonElement>>('boutonFermer');
  // Élément qui avait le focus avant l'ouverture (le bouton « Panier »), pour le lui rendre
  private focusAvant: HTMLElement | null = null;

  protected readonly formaterPrix = formaterPrix;

  constructor() {
    // Panier ouvert : la page derrière ne défile plus
    effect(() => {
      const ouvert = this.lePanier.estOuvert();
      document.body.classList.toggle('sans-defilement', ouvert);
      untracked(() => {
        if (ouvert) this.focusAvant = document.activeElement as HTMLElement | null;
        else this.focusAvant?.focus();
      });
    });

    // Dès que le tiroir est affiché, le focus va sur « Fermer » (clavier, lecteur d'écran)
    effect(() => this.boutonFermer()?.nativeElement.focus());

    // Changement de page (« Commander », lien…) : le tiroir se referme
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationStart),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.lePanier.fermer());
  }

  protected commander(): void {
    this.lePanier.fermer();
    this.router.navigate(['/paiement'], { queryParams: { commande: 'boutique' } });
  }

  // Nom d'un produit du panier dans la langue choisie (le panier garde le nom de l'époque)
  protected nomProduit(produit: Produit): string {
    return this.catalogue.nomProduit(produit);
  }
}
