import { Component, computed, effect, inject, signal } from '@angular/core';
import { EnteteGuichet } from '../../components/entete-guichet/entete-guichet';
import { langueActive, t } from '../../i18n/langue';
import { Traduction } from '../../i18n/traduire.pipe';
import { BilletGuichet, PeriodeBillets } from '../../models/billet-guichet';
import { Api, messageErreur } from '../../services/api';
import { formaterDate, formaterPrix, numeroCourt, simplifier } from '../../utils/formats';

// Un billet est repéré par sa réservation et sa place
const cle = (b: BilletGuichet) => `${b.reservationId}-${b.place}`;

// Guichet, historique : tous les billets vendus (en ligne et au comptoir). L'employé cherche un
// billet par nom du client, film, numéro de réservation, salle ou place, et peut l'annuler :
// la place redevient libre pour tout le monde, et le billet reste dans la liste, « Annulé »
// (le spectateur le voit aussi dans son compte). Une séance déjà commencée ne s'annule plus.
@Component({
  selector: 'app-guichet-historique',
  imports: [EnteteGuichet, Traduction],
  templateUrl: './guichet-historique.html',
  styleUrl: './guichet-historique.scss',
})
export class GuichetHistorique {
  private readonly api = inject(Api);

  protected readonly periodes: PeriodeBillets[] = ['a-venir', 'passees', 'tout'];
  protected readonly periode = signal<PeriodeBillets>('a-venir');

  // null : en cours de chargement
  protected readonly billets = signal<BilletGuichet[] | null>(null);
  protected readonly erreurChargement = signal('');

  constructor() {
    // Nouvelle période → on redemande la liste au serveur
    let demande = 0;
    effect(async () => {
      const periode = this.periode();
      const numero = ++demande;
      this.billets.set(null);
      this.erreurChargement.set('');
      try {
        const liste = await this.api.billetsGuichet(periode);
        if (numero === demande) this.billets.set(liste);
      } catch (erreur) {
        if (numero === demande) {
          this.billets.set([]);
          this.erreurChargement.set(messageErreur(erreur));
        }
      }
    });
  }

  // ---------- Recherche ----------
  protected readonly recherche = signal(''); // nom, film ou numéro de réservation
  protected readonly salle = signal(0); // 0 : toutes les salles
  protected readonly place = signal(''); // « E7 », ou « E » pour toute la rangée

  protected readonly salles = computed(() =>
    [...new Set((this.billets() ?? []).map((b) => b.salle))].sort((a, b) => a - b),
  );

  protected readonly resultats = computed(() => {
    const mots = simplifier(this.recherche()).split(/\s+/).filter(Boolean);
    const salle = this.salle();
    const place = this.place().trim().toUpperCase();
    return (this.billets() ?? []).filter((b) => {
      if (salle && b.salle !== salle) return false;
      if (place && !b.place.startsWith(place)) return false;
      const texte = simplifier(
        [
          b.titre,
          b.titreEn ?? '',
          b.client ? `${b.client.prenom} ${b.client.nom} ${b.client.email}` : '',
          numeroCourt(b.reservationId),
        ].join(' '),
      );
      return mots.every((mot) => texte.includes(mot));
    });
  });

  protected readonly filtresActifs = computed(
    () => !!(this.recherche().trim() || this.salle() || this.place().trim()),
  );

  protected effacerFiltres(): void {
    this.recherche.set('');
    this.salle.set(0);
    this.place.set('');
  }

  // ---------- Annulation ----------
  protected readonly aConfirmer = signal<string | null>(null); // clé du billet à confirmer
  protected readonly enCours = signal<string | null>(null);
  protected readonly message = signal<{ texte: string; erreur: boolean } | null>(null);

  protected demander(b: BilletGuichet): void {
    this.message.set(null);
    this.aConfirmer.set(cle(b));
  }

  protected async annuler(b: BilletGuichet): Promise<void> {
    this.enCours.set(cle(b));
    try {
      const reponse = await this.api.annulerBillet(b.reservationId, b.place);
      const annuleLe = new Date().toISOString();
      this.billets.update((liste) =>
        (liste ?? []).map((x) => (cle(x) === cle(b) ? { ...x, annuleLe } : x)),
      );
      this.message.set({
        texte: t('guichet.histo.annule', {
          place: b.place,
          titre: this.titre(b),
          montant: formaterPrix(reponse.rembourse),
        }),
        erreur: false,
      });
    } catch (erreur) {
      this.message.set({ texte: messageErreur(erreur), erreur: true });
    } finally {
      this.enCours.set(null);
      this.aConfirmer.set(null);
    }
  }

  // ---------- Affichage ----------
  protected readonly cle = cle;
  protected readonly numeroCourt = numeroCourt;
  protected readonly formaterPrix = formaterPrix;

  protected titre(b: BilletGuichet): string {
    return langueActive() === 'en' && b.titreEn ? b.titreEn : b.titre;
  }

  // « Annulé le 19 déc. à 18:42 »
  protected annulation(b: BilletGuichet): string {
    const quand = new Date(b.annuleLe!);
    return t('guichet.histo.annuleLe', {
      date: formaterDate(quand.toLocaleDateString('sv'), { day: 'numeric', month: 'short' }),
      heure: quand.toTimeString().slice(0, 5),
    });
  }

  protected jour(b: BilletGuichet): string {
    return formaterDate(b.date, { weekday: 'short', day: 'numeric', month: 'short' });
  }

  // « Sarra Mejri », « Client au comptoir » ou « Sans compte »
  protected client(b: BilletGuichet): string {
    if (b.client) return `${b.client.prenom} ${b.client.nom}`.trim();
    return t(b.vendeur ? 'guichet.histo.clientComptoir' : 'guichet.histo.sansCompte');
  }

  protected vente(b: BilletGuichet): string {
    return b.vendeur
      ? t('guichet.histo.auComptoir', { nom: b.vendeur })
      : t('guichet.histo.enLigne');
  }
}
