import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { langueActive } from '../../i18n/langue';
import { Produit } from '../../models/produit';
import { Catalogue } from '../../services/catalogue';
import { Panier } from '../../services/panier';
import { TiroirPanier } from './tiroir-panier';

@Component({ template: '' })
class PageVide {}

const bonbons: Produit = {
  id: 7,
  nom: 'Bonbons',
  description: '',
  prix: 5,
  categorie: 'snack',
  image: '',
};

// Le panier s'ouvre par-dessus la page en cours, sans changer de page
describe('components/TiroirPanier', () => {
  let page: HTMLElement;
  let fixture: ReturnType<typeof TestBed.createComponent<TiroirPanier>>;
  let panier: Panier;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    langueActive.set('fr');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'films', component: PageVide },
          { path: 'paiement', component: PageVide },
        ]),
        { provide: Catalogue, useValue: { nomProduit: (p: Produit) => p.nom } },
      ],
    });
    router = TestBed.inject(Router);
    await router.navigateByUrl('/films');
    panier = TestBed.inject(Panier);
    panier.ajouter(bonbons);
    fixture = TestBed.createComponent(TiroirPanier);
    page = fixture.nativeElement;
    await fixture.whenStable();
  });

  afterEach(() => document.body.classList.remove('sans-defilement'));

  it("s'ouvre sur la page en cours et bloque le défilement derrière", async () => {
    expect(page.querySelector('.tiroir')).toBeNull();

    panier.ouvrir();
    await fixture.whenStable();

    expect(page.querySelector('.tiroir')).not.toBeNull();
    expect(page.querySelector('.ligne__nom')?.textContent?.trim()).toBe('Bonbons');
    expect(router.url).toBe('/films');
    expect(document.body.classList).toContain('sans-defilement');
    expect(document.activeElement).toBe(page.querySelector('.tiroir__fermer'));
  });

  it('se ferme avec ✕, le voile ou la touche Échap', async () => {
    for (const fermer of [
      () => page.querySelector<HTMLButtonElement>('.tiroir__fermer')!.click(),
      () => page.querySelector<HTMLElement>('.voile')!.click(),
      () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })),
    ]) {
      panier.ouvrir();
      await fixture.whenStable();
      fermer();
      await fixture.whenStable();
      expect(page.querySelector('.tiroir')).toBeNull();
      expect(document.body.classList).not.toContain('sans-defilement');
    }
  });

  it('« Commander » ferme le tiroir et va au paiement', async () => {
    panier.ouvrir();
    await fixture.whenStable();

    page.querySelector<HTMLButtonElement>('.tiroir__bouton')!.click();
    await fixture.whenStable();

    expect(page.querySelector('.tiroir')).toBeNull();
    expect(router.url).toBe('/paiement?commande=boutique');
  });
});
