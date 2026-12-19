import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { langueActive } from '../../i18n/langue';
import { BilletGuichet } from '../../models/billet-guichet';
import { Api } from '../../services/api';
import { Compte } from '../../services/compte';
import { GuichetHistorique } from './guichet-historique';

const billet = (b: Partial<BilletGuichet>): BilletGuichet => ({
  reservationId: 1795000000032,
  place: 'E7',
  tarif: 'plein',
  prix: 12,
  seanceId: 1,
  date: '2027-01-10',
  heure: '17:30',
  salle: 3,
  version: 'VO',
  filmId: 3,
  titre: 'Project Hail Mary',
  client: null,
  vendeur: null,
  venduLe: '2026-12-19T10:00:00Z',
  passee: false,
  annuleLe: null,
  ...b,
});

// Guichet, historique : tous les billets, la recherche et l'annulation
describe('pages/GuichetHistorique', () => {
  let page: HTMLElement;
  let fixture: ReturnType<typeof TestBed.createComponent<GuichetHistorique>>;
  let api: { billetsGuichet: ReturnType<typeof vi.fn>; annulerBillet: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    langueActive.set('fr');
    api = {
      billetsGuichet: vi.fn().mockResolvedValue([
        billet({ client: { prenom: 'Sarra', nom: 'Mejri', email: 'sarra@exemple.tn' } }),
        billet({
          place: 'E8',
          reservationId: 1795000000033,
          vendeur: 'Accueil',
          tarif: 'etudiant',
          prix: 9,
        }),
        billet({
          place: 'B2',
          reservationId: 1795000000040,
          titre: 'Dune : Deuxième partie',
          salle: 5,
        }),
        billet({ place: 'A1', reservationId: 1795000000041, passee: true }),
      ]),
      annulerBillet: vi.fn().mockResolvedValue({
        annule: 'E7',
        reservationId: 1795000000032,
        reservationAnnulee: true,
        rembourse: 12,
      }),
    };
    await TestBed.configureTestingModule({
      imports: [GuichetHistorique],
      providers: [
        provideRouter([]),
        { provide: Api, useValue: api },
        {
          provide: Compte,
          useValue: { utilisateur: signal({ prenom: 'Accueil', nom: 'Cinnow', personnel: true }) },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(GuichetHistorique);
    page = fixture.nativeElement;
    await fixture.whenStable();
  });

  const places = () => [...page.querySelectorAll('tbody .place')].map((e) => e.textContent?.trim());
  const saisir = async (selecteur: string, valeur: string, evenement = 'input') => {
    const champ = page.querySelector<HTMLInputElement | HTMLSelectElement>(selecteur)!;
    champ.value = valeur;
    champ.dispatchEvent(new Event(evenement));
    await fixture.whenStable();
  };

  it('montre tous les billets à venir : client, vente en ligne ou au comptoir', () => {
    expect(api.billetsGuichet).toHaveBeenCalledWith('a-venir');
    expect(places()).toEqual(['E7', 'E8', 'B2', 'A1']);
    expect(page.querySelector('.compte')?.textContent).toContain('4 billets');
    const lignes = page.querySelectorAll('tbody tr');
    expect(lignes[0].textContent).toContain('Sarra Mejri');
    expect(lignes[0].textContent).toContain('En ligne');
    expect(lignes[1].textContent).toContain('Client au comptoir');
    expect(lignes[1].textContent).toContain('Au comptoir · Accueil');
    expect(lignes[1].textContent).toContain('Réservation n° 000033');
  });

  it('cherche par client ou film (sans accents), par salle et par place', async () => {
    await saisir('input[type=search]', 'sarra');
    expect(places()).toEqual(['E7']);

    await saisir('input[type=search]', 'deuxieme');
    expect(places()).toEqual(['B2']);

    await saisir('input[type=search]', '');
    await saisir('select', '3', 'change');
    expect(places()).toEqual(['E7', 'E8', 'A1']);

    await saisir('.champ--court input', 'e');
    expect(places()).toEqual(['E7', 'E8']);

    await saisir('.champ--court input', 'zz');
    expect(page.querySelector('.vide')?.textContent).toContain('Aucun billet ne correspond');
  });

  it('annule un billet après confirmation : la ligne reste, marquée « Annulé », et le montant est indiqué', async () => {
    page.querySelector<HTMLButtonElement>('tbody tr .annuler')!.click();
    await fixture.whenStable();
    expect(page.querySelector('.confirmer')?.textContent).toContain('Annuler la place E7 ?');

    page.querySelector<HTMLButtonElement>('.confirmer .bouton')!.click();
    await fixture.whenStable();
    expect(api.annulerBillet).toHaveBeenCalledWith(1795000000032, 'E7');
    expect(places()).toEqual(['E7', 'E8', 'B2', 'A1']);
    const ligne = page.querySelector('tbody tr')!;
    expect(ligne.classList).toContain('annule');
    expect(ligne.querySelector('s.place')?.textContent).toBe('E7');
    expect(ligne.querySelector('.annuler')).toBeNull();
    expect(ligne.textContent).toContain('Annulé le');
    expect(page.querySelector('.message')?.textContent).toContain('Billet E7');
    expect(page.querySelector('.message')?.textContent).toContain('à rembourser');
  });

  it('une séance passée reste dans l’historique, mais sans bouton d’annulation', () => {
    const passee = page.querySelectorAll('tbody tr')[3];
    expect(passee.classList).toContain('passee');
    expect(passee.querySelector('.annuler')).toBeNull();
    expect(passee.textContent).toContain('Séance passée');
  });

  it('change de période : la liste est redemandée au serveur', async () => {
    page.querySelectorAll<HTMLButtonElement>('.filtre')[1].click();
    await fixture.whenStable();
    expect(api.billetsGuichet).toHaveBeenLastCalledWith('passees');
  });
});
