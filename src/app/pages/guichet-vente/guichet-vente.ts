import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { EnteteGuichet } from '../../components/entete-guichet/entete-guichet';
import { PlanSalle } from '../../components/plan-salle/plan-salle';
import { QrCode } from '../../components/qr-code/qr-code';
import { CleTraduction, traduire } from '../../i18n/langue';
import { Traduction } from '../../i18n/traduire.pipe';
import { Tarif, VenteGuichet } from '../../models/vente-guichet';
import { Api, messageErreur } from '../../services/api';
import { Catalogue } from '../../services/catalogue';
import { dateLongue, formaterPrix, numeroCourt, seanceEstPassee } from '../../utils/formats';

const TARIFS: Tarif[] = ['plein', 'etudiant', 'enfant'];
// Tarif « moins de 12 ans » : séances avant 20 h (même règle que le serveur et la page À propos)
const HEURE_LIMITE_ENFANT = '20:00';

// « F12 » et « F7 » → F7 avant F12 (tri par rangée, puis par numéro)
const triPlaces = (a: string, b: string) =>
  a[0].localeCompare(b[0]) || Number(a.slice(1)) - Number(b.slice(1));

// Guichet, page 2 : le plan de la salle d'une séance. L'employé clique sur les sièges demandés,
// choisit le tarif de chaque place (sur justificatif), encaisse, puis imprime un billet par place.
// Même plan et même mise en page sombre que la réservation en ligne, sans snacks ni paiement en ligne.
@Component({
  selector: 'app-guichet-vente',
  imports: [RouterLink, EnteteGuichet, PlanSalle, QrCode, Traduction],
  templateUrl: './guichet-vente.html',
  styleUrl: './guichet-vente.scss',
  host: { '[class.clair]': '!!vente()' }, // billets : page claire, comme la confirmation (et l'impression)
})
export class GuichetVente {
  // Le « :seanceId » de l'adresse /guichet/:seanceId
  readonly seanceId = input.required<string>();

  private readonly catalogue = inject(Catalogue);
  private readonly api = inject(Api);

  protected readonly seance = computed(() => {
    const seance = this.catalogue.seance(Number(this.seanceId()));
    return seance && !seanceEstPassee(seance) ? seance : undefined;
  });
  protected readonly film = computed(() => this.catalogue.film(this.seance()?.filmId));
  protected readonly dateSeance = computed(() => {
    const seance = this.seance();
    return seance ? dateLongue(seance.date) : '';
  });

  // Vrai pendant que le serveur confirme les places libres (même message que la réservation)
  protected readonly verification = signal(true);

  constructor() {
    // En ouvrant la page, on redemande la séance : places vendues en ligne ou à l'autre guichet
    effect(() => {
      const id = Number(this.seanceId());
      untracked(() => this.actualiser(id));
    });
    // Vente enregistrée : le focus va sur « Imprimer les billets » (Entrée suffit pour imprimer)
    effect(() => {
      if (this.vente()) setTimeout(() => this.boutonImprimer()?.nativeElement.focus());
    });
  }

  private async actualiser(id: number): Promise<void> {
    this.verification.set(true);
    await this.catalogue.actualiserSeance(id);
    this.places.update((places) => places.filter((p) => !this.occupees().has(p.place)));
    this.verification.set(false);
  }

  // ---------- Places et tarifs ----------
  private readonly salle = this.catalogue.salle();
  protected readonly occupees = computed(() => new Set(this.seance()?.placesOccupees ?? []));
  protected readonly places = signal<{ place: string; tarif: Tarif }[]>([]);
  protected readonly choisies = computed(() => this.places().map((p) => p.place));

  protected readonly tarifs = TARIFS;
  protected readonly enfantPermis = computed(
    () => (this.seance()?.heure ?? '') < HEURE_LIMITE_ENFANT,
  );

  protected prix(tarif: Tarif): number {
    return {
      plein: this.salle.prixPlace,
      etudiant: this.salle.prixEtudiant,
      enfant: this.salle.prixEnfant,
    }[tarif];
  }

  // Clic sur un siège : ajouté au plein tarif (le plus courant), ou retiré s'il était choisi
  protected basculerPlace(place: string): void {
    if (this.occupees().has(place)) return;
    this.erreur.set('');
    this.places.update((places) => {
      if (places.some((p) => p.place === place)) return places.filter((p) => p.place !== place);
      if (places.length >= this.salle.maxPlaces) return places;
      return [...places, { place, tarif: 'plein' as Tarif }].sort((a, b) =>
        triPlaces(a.place, b.place),
      );
    });
  }

  protected changerTarif(place: string, tarif: Tarif): void {
    this.places.update((places) => places.map((p) => (p.place === place ? { ...p, tarif } : p)));
  }

  // Total affiché pendant le choix. À l'encaissement, c'est le serveur qui calcule le vrai prix.
  protected readonly total = computed(() =>
    this.places().reduce((somme, p) => somme + this.prix(p.tarif), 0),
  );

  // ---------- Encaissement ----------
  protected readonly envoiEnCours = signal(false);
  protected readonly erreur = signal('');
  protected readonly vente = signal<VenteGuichet | null>(null);
  private readonly boutonImprimer = viewChild<ElementRef<HTMLButtonElement>>('boutonImprimer');

  protected async encaisser(): Promise<void> {
    const seance = this.seance();
    if (!seance || !this.places().length || this.envoiEnCours()) return;
    this.envoiEnCours.set(true);
    this.erreur.set('');
    try {
      this.vente.set(await this.api.vendreAuGuichet(seance.id, this.places()));
      this.places.set([]);
      this.catalogue.actualiserSeance(seance.id); // les places vendues passent en gris
    } catch (erreur) {
      this.erreur.set(messageErreur(erreur));
      // Places prises entre-temps (en ligne…) : on met le plan à jour et on les retire du choix
      if (erreur instanceof HttpErrorResponse && erreur.status === 409) {
        await this.actualiser(seance.id);
      }
    } finally {
      this.envoiEnCours.set(false);
    }
  }

  // Un billet par place, imprimés par l'imprimante du comptoir (fenêtre d'impression du navigateur)
  // Titres des cases du billet (SCREEN, SEAT…), en anglais comme le reste du billet
  protected readonly libellesBillet = {
    salle: traduire('en', 'guichet.billet.salle'),
    place: traduire('en', 'guichet.billet.place'),
    version: traduire('en', 'guichet.billet.version'),
    prix: traduire('en', 'guichet.billet.prix'),
    entreeSalle: traduire('en', 'guichet.billet.entreeSalle'),
  };

  // Les textes des billets, toujours en anglais (titre anglais du film, date, prix en TND…)
  protected readonly billets = computed(() => {
    const vente = this.vente();
    const film = this.film();
    const seance = this.seance();
    if (!vente || !film || !seance) return [];
    const en = (cle: CleTraduction, parametres: Record<string, string | number> = {}) =>
      traduire('en', cle, parametres);
    const n = numeroCourt(vente.id);

    return vente.places.map((p, i) => ({
      id: vente.id,
      entree: en('guichet.billet.entree', { i: i + 1, total: vente.places.length }),
      titre: film.traductions?.en?.titre ?? film.titre,
      date: `${dateLongue(seance.date, 'en')} · ${seance.heure}`,
      salle: seance.salle,
      place: p.place,
      version: en(`version.${seance.version}` as CleTraduction),
      prix: formaterPrix(p.prix, 'en'),
      tarif: en(`guichet.tarif.${p.tarif}` as CleTraduction),
      numero: en('guichet.billet.numero', { n }),
      code: en('conf.code', { n }),
    }));
  });

  protected imprimer(): void {
    window.print();
  }

  protected readonly formaterPrix = formaterPrix;
}
