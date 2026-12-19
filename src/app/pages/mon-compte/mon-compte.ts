import {
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { QrCode } from '../../components/qr-code/qr-code';
import { Avis } from '../../models/avis';
import { LigneProduit } from '../../models/produit';
import { Reservation } from '../../models/reservation';
import { Seance } from '../../models/seance';
import { Utilisateur } from '../../models/utilisateur';
import { Api, messageErreur } from '../../services/api';
import { AvisService } from '../../services/avis';
import { Catalogue } from '../../services/catalogue';
import { Compte } from '../../services/compte';
import { CleTraduction, t } from '../../i18n/langue';
import { Traduction } from '../../i18n/traduire.pipe';
import {
  dateLongue,
  etoiles,
  formaterPrix,
  numeroCourt,
  seanceEstPassee,
} from '../../utils/formats';
import { estModeTest } from '../../utils/mode-test';

type Onglet = 'billets' | 'commandes' | 'avis' | 'profil';
const ONGLETS: Onglet[] = ['billets', 'commandes', 'avis', 'profil'];

@Component({
  selector: 'app-mon-compte',
  imports: [FormsModule, NgTemplateOutlet, RouterLink, QrCode, Traduction],
  templateUrl: './mon-compte.html',
  styleUrl: './mon-compte.scss',
})
export class MonCompte {
  // ?onglet=avis dans l'adresse ouvre directement l'onglet des avis.
  // ?film=12 (lien « Noter ce film » de la fiche) ouvre en plus le formulaire de ce film.
  readonly onglet = input<string>();
  readonly film = input<string>();

  private readonly compte = inject(Compte);
  private readonly avisService = inject(AvisService);
  private readonly catalogue = inject(Catalogue);
  private readonly api = inject(Api);

  protected readonly utilisateur = this.compte.utilisateur;

  constructor() {
    // Compte du personnel (e-mail en @cinnow.com) : son espace, c'est le guichet
    const router = inject(Router);
    effect(() => {
      if (this.utilisateur()?.personnel) router.navigate(['/guichet'], { replaceUrl: true });
    });
  }

  // ---------- Connexion / inscription ----------
  protected readonly mode = signal<'connexion' | 'inscription'>('connexion');
  protected readonly prenom = signal('');
  protected readonly nom = signal('');
  protected readonly email = signal('');
  protected readonly motDePasse = signal('');
  protected readonly erreur = signal('');
  protected readonly envoiEnCours = signal(false); // connexion ou inscription en route vers le serveur

  protected changerMode(mode: 'connexion' | 'inscription'): void {
    this.mode.set(mode);
    this.erreur.set('');
  }

  // Le serveur vérifie le mot de passe (bcrypt) et renvoie un jeton de connexion (JWT)
  protected async valider(): Promise<void> {
    if (this.envoiEnCours()) return;
    // Compte de démonstration : « admin » / « admin » ouvre le compte admin@cinnow.tn
    const email = estModeTest(this.email()) ? 'admin@cinnow.tn' : this.email().trim().toLowerCase();
    const motDePasse = estModeTest(this.motDePasse()) ? 'admin' : this.motDePasse();
    const inscription = this.mode() === 'inscription';
    if (inscription && !this.prenom().trim()) {
      return this.erreur.set(t('compte.err.prenom'));
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return this.erreur.set(t('err.email'));
    }
    if (inscription ? motDePasse.length < 6 : !motDePasse) {
      return this.erreur.set(t('compte.err.mdp'));
    }

    this.envoiEnCours.set(true);
    this.erreur.set('');
    try {
      if (inscription) {
        await this.compte.inscription({
          prenom: this.prenom().trim(),
          nom: this.nom().trim(),
          email,
          motDePasse,
        });
      } else {
        await this.compte.connexion(email, motDePasse);
      }
      this.motDePasse.set('');
    } catch (erreur) {
      this.erreur.set(this.messageCompte(erreur));
    } finally {
      this.envoiEnCours.set(false);
    }
  }

  // 401 : mauvais mot de passe ; 409 : e-mail déjà utilisé par un autre compte ;
  // 403 : adresse @cinnow.com, réservée au personnel du cinéma
  private messageCompte(erreur: unknown): string {
    if (erreur instanceof HttpErrorResponse && erreur.status === 401) {
      return t('compte.err.identifiants');
    }
    if (erreur instanceof HttpErrorResponse && erreur.status === 409) {
      return t('compte.err.emailPris');
    }
    if (erreur instanceof HttpErrorResponse && erreur.status === 403) {
      return t('compte.err.emailPersonnel');
    }
    return messageErreur(erreur);
  }

  // ---------- Onglets ----------
  // « libelle » : clé du texte, traduite dans le HTML
  protected readonly onglets: { id: Onglet; libelle: CleTraduction }[] = [
    { id: 'billets', libelle: 'compte.onglet.billets' },
    { id: 'commandes', libelle: 'compte.onglet.commandes' },
    { id: 'avis', libelle: 'compte.onglet.avis' },
    { id: 'profil', libelle: 'compte.onglet.profil' },
  ];

  protected readonly ongletActif = linkedSignal<Onglet>(() => {
    const demande = this.onglet() as Onglet;
    return ONGLETS.includes(demande) ? demande : 'billets';
  });

  // ---------- Billets ----------
  // Chaque billet avec sa séance et son film
  private readonly billets = computed(() =>
    this.compte.billets().flatMap((billet) => {
      const seance = this.catalogue.seance(billet.seanceId);
      const film = this.catalogue.film(seance?.filmId);
      return seance && film ? [{ billet, seance, film, passe: seanceEstPassee(seance) }] : [];
    }),
  );

  protected readonly aVenir = computed(() =>
    this.billets()
      .filter((b) => !b.passe)
      .sort((a, b) =>
        `${a.seance.date}${a.seance.heure}`.localeCompare(`${b.seance.date}${b.seance.heure}`),
      ),
  );

  protected readonly passes = computed(() =>
    this.billets()
      .filter((b) => b.passe)
      .sort((a, b) =>
        `${b.seance.date}${b.seance.heure}`.localeCompare(`${a.seance.date}${a.seance.heure}`),
      ),
  );

  // « 1 × Popcorn moyen, 2 × Boisson 50 cl »
  protected texteArticles(lignes: LigneProduit[]): string {
    return lignes
      .map((ligne) => `${ligne.quantite} × ${this.catalogue.nomProduit(ligne.produit)}`)
      .join(', ');
  }

  // ---------- Annulation d'une réservation ----------
  // Possible jusqu'à 2 h avant la séance (même règle que le serveur, voir backend/routes/achats.js)
  protected annulable(seance: Seance): boolean {
    return new Date(`${seance.date}T${seance.heure}`).getTime() - Date.now() >= 2 * 60 * 60 * 1000;
  }

  protected readonly billetAAnnuler = signal<number | null>(null); // confirmation ouverte sous ce billet
  protected readonly annulationEnCours = signal(false);
  protected readonly erreurAnnulation = signal('');
  protected readonly messageAnnulation = signal(''); // « Réservation annulée… » une fois fait

  protected demanderAnnulation(id: number): void {
    this.billetAAnnuler.set(id);
    this.erreurAnnulation.set('');
    this.messageAnnulation.set('');
  }

  // Le serveur supprime la réservation et libère les places pour les autres spectateurs
  protected async annuler(billet: Reservation): Promise<void> {
    this.annulationEnCours.set(true);
    this.erreurAnnulation.set('');
    try {
      const { rembourse } = await this.api.annulerReservation(billet.id);
      this.compte.retirerBillet(billet.id);
      this.catalogue.actualiserSeance(billet.seanceId); // les places libérées réapparaissent sur le plan
      this.billetAAnnuler.set(null);
      this.messageAnnulation.set(t('compte.annulee', { montant: formaterPrix(rembourse) }));
    } catch (erreur) {
      this.erreurAnnulation.set(messageErreur(erreur));
    } finally {
      this.annulationEnCours.set(false);
    }
  }

  // ---------- Commandes de la boutique ----------
  protected readonly commandes = this.compte.commandes;

  // ---------- Avis ----------
  private readonly idsBillets = computed(() => new Set(this.compte.billets().map((b) => b.id)));

  protected readonly mesAvis = computed(() =>
    this.avisService
      .tous()
      .filter((avis) => avis.billetId !== undefined && this.idsBillets().has(avis.billetId))
      .map((avis) => ({ avis, film: this.catalogue.film(avis.filmId) })),
  );

  protected avisDuBillet(idBillet: number) {
    return this.mesAvis().find(({ avis }) => avis.billetId === idBillet)?.avis;
  }

  // Séances passées pas encore notées (un billet annulé par le cinéma ne permet pas de noter)
  protected readonly aNoter = computed(() =>
    this.passes().filter(({ billet }) => !billet.annulee && !this.avisDuBillet(billet.id)),
  );

  // ---------- « Noter ce film » depuis la fiche d'un film (?film=12) ----------
  // Un avis est lié à un billet : on ne peut noter qu'un film vu à CINNOW (le serveur le vérifie).
  private readonly filmANoter = computed(() => this.catalogue.film(Number(this.film())));

  // Film vu et pas encore noté : son formulaire s'ouvre tout seul (une fois), et la page y descend
  private filmDejaOuvert?: number;
  private readonly ouvrirFilmDemande = effect(() => {
    const film = this.filmANoter();
    const aNoter = film && this.aNoter().find((b) => b.film.id === film.id);
    if (!aNoter || this.filmDejaOuvert === film.id) return;
    this.filmDejaOuvert = film.id;
    untracked(() => this.ouvrirNotation(aNoter.billet.id));
    setTimeout(() =>
      document.querySelector('.a-noter--ouvert')?.scrollIntoView({ block: 'center' }),
    );
  });

  // Sinon, une phrase explique pourquoi le formulaire ne s'ouvre pas :
  // déjà noté, séance encore à venir, ou film pas (encore) vu à CINNOW
  private readonly etatNotation = computed(() => {
    const film = this.filmANoter();
    if (!film || this.aNoter().some((b) => b.film.id === film.id)) return null;
    if (this.mesAvis().some(({ avis }) => avis.filmId === film.id)) return { film, cas: 'deja' };
    const prochaine = this.aVenir().find((b) => b.film.id === film.id && !b.billet.annulee);
    return prochaine ? { film, cas: 'apres', seance: prochaine.seance } : { film, cas: 'pasVu' };
  });

  protected readonly filmPasVu = computed(() => this.etatNotation()?.cas === 'pasVu');

  protected readonly messageNotation = computed(() => {
    const etat = this.etatNotation();
    if (!etat) return '';
    const titre = etat.film.titre;
    if (etat.cas === 'deja') return t('compte.noterDeja', { titre });
    if (etat.seance) {
      return t('compte.noterApres', {
        titre,
        date: dateLongue(etat.seance.date),
        heure: etat.seance.heure,
      });
    }
    return t('compte.noterPasVu', { titre });
  });

  // Formulaire de notation (un seul ouvert à la fois)
  protected readonly billetANoter = signal<number | null>(null);
  protected readonly noteFilm = signal(0);
  protected readonly noteService = signal(0);
  protected readonly commentaire = signal('');
  protected readonly erreurAvis = signal('');
  protected readonly publicationEnCours = signal(false); // avis en route vers le serveur
  protected readonly notes = [1, 2, 3, 4, 5];

  // Avis publié en cours de modification (le même formulaire, rempli avec l'avis actuel)
  protected readonly avisEnModification = signal<number | null>(null);

  protected ouvrirNotation(idBillet: number): void {
    this.ongletActif.set('avis');
    this.avisEnModification.set(null);
    this.billetANoter.set(idBillet);
    this.noteFilm.set(0);
    this.noteService.set(0);
    this.commentaire.set('');
    this.erreurAvis.set('');
  }

  protected ouvrirModification(avis: Avis): void {
    this.billetANoter.set(null);
    this.avisASupprimer.set(null);
    this.avisEnModification.set(avis.id);
    this.noteFilm.set(avis.noteFilm);
    this.noteService.set(avis.noteService);
    this.commentaire.set(avis.commentaire);
    this.erreurAvis.set('');
  }

  protected fermerFormulaire(): void {
    this.billetANoter.set(null);
    this.avisEnModification.set(null);
  }

  // Bouton du formulaire : publie un nouvel avis, ou enregistre les modifications d'un avis publié.
  // Dans les 2 cas, le serveur garde l'avis et la fiche du film affiche la nouvelle version.
  protected async envoyerAvis(): Promise<void> {
    if (!this.utilisateur()) return;
    if (!this.noteFilm() || !this.noteService()) {
      return this.erreurAvis.set(t('compte.err.notes'));
    }
    const notes = {
      noteFilm: this.noteFilm(),
      noteService: this.noteService(),
      commentaire: this.commentaire().trim(),
    };

    this.publicationEnCours.set(true);
    try {
      const enModification = this.mesAvis().find(
        ({ avis }) => avis.id === this.avisEnModification(),
      )?.avis;
      if (enModification) {
        await this.avisService.modifier(enModification, notes);
        this.fermerFormulaire();
        return;
      }
      const aNoter = this.aNoter().find(({ billet }) => billet.id === this.billetANoter());
      if (!aNoter) return;
      // Le serveur vérifie que ce billet est bien le nôtre, et signe l'avis avec notre nom
      await this.avisService.publier({
        filmId: aNoter.film.id,
        billetId: aNoter.billet.id,
        ...notes,
      });
      this.fermerFormulaire();
    } catch (erreur) {
      this.erreurAvis.set(messageErreur(erreur));
    } finally {
      this.publicationEnCours.set(false);
    }
  }

  // Suppression d'un avis (avec confirmation)
  protected readonly avisASupprimer = signal<number | null>(null);
  protected readonly suppressionEnCours = signal(false);
  protected readonly erreurSuppression = signal('');

  protected demanderSuppression(id: number): void {
    this.fermerFormulaire();
    this.avisASupprimer.set(id);
    this.erreurSuppression.set('');
  }

  protected async supprimerAvis(avis: Avis): Promise<void> {
    this.suppressionEnCours.set(true);
    try {
      await this.avisService.supprimer(avis);
      this.avisASupprimer.set(null);
    } catch (erreur) {
      this.erreurSuppression.set(messageErreur(erreur));
    } finally {
      this.suppressionEnCours.set(false);
    }
  }

  // ---------- Profil ----------
  // Copies modifiables du profil (remises à jour si le compte change)
  protected readonly profilPrenom = linkedSignal(() => this.utilisateur()?.prenom ?? '');
  protected readonly profilNom = linkedSignal(() => this.utilisateur()?.nom ?? '');
  protected readonly profilEmail = linkedSignal(() => this.utilisateur()?.email ?? '');
  protected readonly profilTelephone = linkedSignal(() => this.utilisateur()?.telephone ?? '');
  protected readonly profilVersion = linkedSignal<Utilisateur['versionPreferee']>(
    () => this.utilisateur()?.versionPreferee ?? 'peu-importe',
  );
  protected readonly profilNewsletter = linkedSignal(() => this.utilisateur()?.newsletter ?? false);
  protected readonly profilEnregistre = signal(false);
  protected readonly erreurProfil = signal('');
  protected readonly profilEnCours = signal(false);

  protected async enregistrerProfil(): Promise<void> {
    if (this.profilEnCours()) return;
    const email = this.profilEmail().trim().toLowerCase();
    if (!this.profilPrenom().trim())
      return this.erreurProfil.set(t('compte.err.prenomObligatoire'));
    if (!/^\S+@\S+\.\S+$/.test(email)) return this.erreurProfil.set(t('err.email'));

    this.profilEnCours.set(true);
    this.erreurProfil.set('');
    try {
      await this.compte.modifierProfil({
        prenom: this.profilPrenom().trim(),
        nom: this.profilNom().trim(),
        email,
        telephone: this.profilTelephone().trim(),
        versionPreferee: this.profilVersion(),
        newsletter: this.profilNewsletter(),
      });
      this.profilEnregistre.set(true);
    } catch (erreur) {
      this.erreurProfil.set(this.messageCompte(erreur));
    } finally {
      this.profilEnCours.set(false);
    }
  }

  protected deconnexion(): void {
    this.compte.deconnexion();
    this.ongletActif.set('billets');
    this.billetANoter.set(null);
  }

  // Fonctions utilisées dans le HTML
  protected readonly dateLongue = dateLongue;
  protected readonly etoiles = etoiles;
  protected readonly formaterPrix = formaterPrix;
  protected readonly numeroCourt = numeroCourt;
}
