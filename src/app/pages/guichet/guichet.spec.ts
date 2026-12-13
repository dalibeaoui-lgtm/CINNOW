import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { langueActive } from '../../i18n/langue';
import { Film } from '../../models/film';
import { Seance } from '../../models/seance';
import { Catalogue } from '../../services/catalogue';
import { Compte } from '../../services/compte';
import { versAAAAMMJJ } from '../../utils/formats';
import { Guichet } from './guichet';

const aujourdhui = new Date();
const demain = versAAAAMMJJ(
  new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() + 1),
);

const film = (id: number, titre: string): Film => ({
  id,
  titre,
  realisateur: '',
  genre: 'Drame',
  duree: 107,
  synopsis: '',
  affiche: '',
  bandeAnnonce: '',
  note: 4,
  statut: 'a-l-affiche',
  dateSortie: '2026-01-01',
});
const seance = (id: number, filmId: number, heure: string, placesOccupees: string[] = []) =>
  ({ id, filmId, date: demain, heure, salle: 1, version: 'VF', placesOccupees }) as Seance;

// Guichet, page 1 : les films du jour et leurs séances, pour le personnel
describe('pages/Guichet', () => {
  let page: HTMLElement;
  let fixture: ReturnType<typeof TestBed.createComponent<Guichet>>;

  beforeEach(async () => {
    langueActive.set('fr');
    const fauxCatalogue = {
      films: signal([
        film(1, 'Whiplash'),
        film(2, 'Dune : Deuxième partie'),
        film(3, 'Sans séance'),
      ]),
      // Salle de 8 places (2 rangées de 4)
      salle: signal({ rangees: ['A', 'B'], placesParRangee: 4 }),
      seances: signal([
        seance(201, 2, '17:30', ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4']), // complète
        seance(101, 1, '14:00', ['A1']),
        seance(102, 1, '21:00'),
      ]),
      actualiserSeances: vi.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [Guichet],
      providers: [
        provideRouter([]),
        { provide: Catalogue, useValue: fauxCatalogue },
        {
          provide: Compte,
          useValue: { utilisateur: signal({ prenom: 'Accueil', nom: 'Cinnow', personnel: true }) },
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Guichet);
    page = fixture.nativeElement;
    await fixture.whenStable();
  });

  const titres = () => [...page.querySelectorAll('.film__titre')].map((e) => e.textContent?.trim());

  it('montre les films qui ont des séances (côte à côte), rangés par heure de la première séance', () => {
    expect(titres()).toEqual(['Whiplash', 'Dune : Deuxième partie']);
    expect(page.querySelector('.filtre')?.textContent?.trim()).toBe('Demain');
  });

  it('chaque séance mène au plan de la salle, avec les places libres', () => {
    const lien = page.querySelector<HTMLAnchorElement>('a.horaire')!;
    expect(lien.getAttribute('href')).toBe('/guichet/101');
    expect(lien.textContent).toContain('14:00');
    expect(lien.textContent).toContain('7 libres');
  });

  it('une séance complète n’est pas cliquable', () => {
    const complete = page.querySelector('.horaire--complet');
    expect(complete?.tagName).toBe('SPAN');
    expect(complete?.textContent).toContain('Complet');
  });

  it('filtre les films par titre, sans tenir compte des accents', async () => {
    const champ = page.querySelector<HTMLInputElement>('.filtre-titre input')!;
    champ.value = 'deuxieme';
    champ.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(titres()).toEqual(['Dune : Deuxième partie']);

    champ.value = 'zzz';
    champ.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(page.querySelector('.vide')?.textContent).toContain('Aucun film ne correspond');
  });

  it('affiche l’employé connecté dans la barre du guichet', () => {
    expect(page.querySelector('.entete__employe')?.textContent).toContain('Accueil C.');
  });
});
