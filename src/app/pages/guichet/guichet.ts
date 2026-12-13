import { Component, DestroyRef, computed, inject, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EnteteGuichet } from '../../components/entete-guichet/entete-guichet';
import { t } from '../../i18n/langue';
import { Traduction } from '../../i18n/traduire.pipe';
import { Catalogue } from '../../services/catalogue';
import { formaterDate, formaterDuree, seanceEstPassee, versAAAAMMJJ } from '../../utils/formats';

// « Pâte » → « pate » : on compare sans majuscules ni accents
const simplifier = (texte: string) => texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const NB_JOURS = 7;

// Guichet, page 1 : tous les films du jour et leurs séances. L'employé demande au spectateur
// quel film il veut voir, clique sur l'heure de la séance, et le plan de la salle s'ouvre.
// Pas de bande-annonce, d'avis ni de boutique : seulement ce qui sert à vendre une place.
@Component({
  selector: 'app-guichet',
  imports: [RouterLink, EnteteGuichet, Traduction],
  templateUrl: './guichet.html',
  styleUrl: './guichet.scss',
})
export class Guichet {
  private readonly catalogue = inject(Catalogue);

  constructor() {
    // Les places libres changent sans arrêt (ventes en ligne et au comptoir) : on les redemande
    // en ouvrant la page, puis chaque minute
    this.catalogue.actualiserSeances();
    const minuteur = setInterval(() => this.catalogue.actualiserSeances(), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(minuteur));
  }

  // Les jours qui ont encore des séances : aujourd'hui, demain…
  protected readonly jours = computed(() =>
    [
      ...new Set(
        this.catalogue
          .seances()
          .filter((s) => !seanceEstPassee(s))
          .map((s) => s.date),
      ),
    ]
      .sort()
      .slice(0, NB_JOURS),
  );
  protected readonly jourChoisi = linkedSignal(() => this.jours()[0] ?? '');

  // « Aujourd'hui », « Demain », puis « lun. 15 »
  protected nomJour(date: string): string {
    const aujourdhui = new Date();
    if (date === versAAAAMMJJ(aujourdhui)) return t('guichet.aujourdhui');
    const demain = new Date(
      aujourdhui.getFullYear(),
      aujourdhui.getMonth(),
      aujourdhui.getDate() + 1,
    );
    if (date === versAAAAMMJJ(demain)) return t('guichet.demain');
    return formaterDate(date, { weekday: 'short', day: 'numeric' });
  }

  protected readonly filtre = signal(''); // filtre sur le titre

  // Les films qui ont au moins une séance à venir ce jour-là, avec leurs séances et les places libres
  private readonly placesParSeance = computed(() => {
    const salle = this.catalogue.salle();
    return salle.rangees.length * salle.placesParRangee;
  });

  protected readonly filmsDuJour = computed(() => {
    const jour = this.jourChoisi();
    const mots = simplifier(this.filtre()).split(/\s+/).filter(Boolean);
    const seances = this.catalogue
      .seances()
      .filter((s) => s.date === jour && !seanceEstPassee(s))
      .sort((a, b) => a.heure.localeCompare(b.heure));

    return this.catalogue
      .films()
      .filter((film) => {
        const titre = simplifier(`${film.titre} ${film.traductions?.en?.titre ?? ''}`);
        return mots.every((mot) => titre.includes(mot));
      })
      .map((film) => ({
        film,
        seances: seances
          .filter((s) => s.filmId === film.id)
          .map((seance) => ({
            seance,
            libres: this.placesParSeance() - seance.placesOccupees.length,
          })),
      }))
      .filter((ligne) => ligne.seances.length)
      .sort((a, b) => a.seances[0].seance.heure.localeCompare(b.seances[0].seance.heure));
  });

  protected readonly formaterDuree = formaterDuree;
}
