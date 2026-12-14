import {
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { Traduction } from '../../i18n/traduire.pipe';
import { Produit } from '../../models/produit';
import { Panier } from '../../services/panier';
import { formaterPrix } from '../../utils/formats';

// Tailles de l'étagère : hauteur d'un poster ouvert, et largeur minimale d'un dos fermé.
// Un poster ouvert garde les proportions d'une affiche (2 / 3).
const GRAND = { hauteur: 400, dos: 52 };
const PETIT = { hauteur: 300, dos: 34 }; // téléphone

// Les posters de la boutique rangés comme des livres : on ne voit que leur dos.
// Le poster sous la souris (ou touché, ou atteint au clavier) s'ouvre en entier,
// et se referme quand la souris quitte la rangée.
@Component({
  selector: 'app-etagere-posters',
  imports: [Traduction],
  templateUrl: './etagere-posters.html',
  styleUrl: './etagere-posters.scss',
  host: {
    '[style.--hauteur.px]': 'taille().hauteur',
    '[style.--ouvert.px]': 'largeurOuverte()',
  },
})
export class EtagerePosters {
  readonly produits = input.required<Produit[]>();
  // « Ajouter » : la boutique ajoute au panier et affiche sa petite notification
  readonly ajouter = output<Produit>();

  protected readonly lePanier = inject(Panier);
  protected readonly formaterPrix = formaterPrix;

  // Largeur disponible, suivie pendant que la fenêtre change de taille
  private readonly largeur = signal(1200);
  protected readonly taille = computed(() => (this.largeur() < 600 ? PETIT : GRAND));
  protected readonly largeurOuverte = computed(() => Math.round((this.taille().hauteur * 2) / 3));

  // Les posters répartis sur plusieurs rangées, autant que la largeur le permet
  protected readonly etageres = computed(() => {
    const produits = this.produits();
    const utile = this.largeur() - this.largeurOuverte();
    const parRangee = Math.max(4, Math.floor(utile / this.taille().dos) + 1);
    // Rangées à peu près également remplies
    // (37 posters sur 6 rangées → 7 + 6 + 6 + 6 + 6 + 6, et non 7 + 7 + 7 + 7 + 7 + 2)
    const nombre = Math.ceil(produits.length / parRangee);
    const etageres: Produit[][] = [];
    let debut = 0;
    for (let rangee = 0; rangee < nombre; rangee++) {
      const taille =
        Math.floor(produits.length / nombre) + (rangee < produits.length % nombre ? 1 : 0);
      etageres.push(produits.slice(debut, debut + taille));
      debut += taille;
    }
    return etageres;
  });

  // Poster ouvert sur chaque rangée : aucun au départ. Remis à zéro si la répartition change.
  private readonly ouverts = linkedSignal<Produit[][], Record<number, number | undefined>>({
    source: this.etageres,
    computation: () => ({}),
  });

  protected idOuvert(rangee: number): number | undefined {
    return this.ouverts()[rangee];
  }

  protected ouvrir(rangee: number, produit: Produit): void {
    if (this.idOuvert(rangee) === produit.id) return;
    this.ouverts.update((ouverts) => ({ ...ouverts, [rangee]: produit.id }));
  }

  // La souris quitte la rangée (ou le focus clavier en sort) : tous ses posters se referment
  protected fermer(rangee: number): void {
    if (this.idOuvert(rangee) === undefined) return;
    this.ouverts.update((ouverts) => ({ ...ouverts, [rangee]: undefined }));
  }

  protected focusSort(rangee: number, evenement: FocusEvent): void {
    const rangeeHtml = evenement.currentTarget as HTMLElement;
    if (!rangeeHtml.contains(evenement.relatedTarget as Node | null)) this.fermer(rangee);
  }

  // « Poster Dune : Deuxième partie » → « Dune : Deuxième partie » (écrit sur le dos)
  protected titreDos(produit: Produit): string {
    return produit.nom.replace(/^poster\s+/i, '').replace(/\s+poster$/i, '');
  }

  constructor() {
    const element: HTMLElement = inject(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const observateur = new ResizeObserver(([entree]) =>
        this.largeur.set(Math.round(entree.contentRect.width)),
      );
      observateur.observe(element);
      destroyRef.onDestroy(() => observateur.disconnect());
    });
  }
}
