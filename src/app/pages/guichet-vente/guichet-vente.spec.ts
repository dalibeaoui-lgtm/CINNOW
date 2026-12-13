import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { langueActive } from '../../i18n/langue';
import { Film } from '../../models/film';
import { Seance } from '../../models/seance';
import { Api } from '../../services/api';
import { Catalogue } from '../../services/catalogue';
import { Compte } from '../../services/compte';
import { formaterPrix, versAAAAMMJJ } from '../../utils/formats';
import { GuichetVente } from './guichet-vente';

const aujourdhui = new Date();
const demain = versAAAAMMJJ(
  new Date(aujourdhui.getFullYear(), aujourdhui.getMonth(), aujourdhui.getDate() + 1),
);
// Titre français sur le site, titre anglais sur le billet
const vaiana = {
  id: 1,
  titre: 'Vaiana : la légende du bout du monde',
  affiche: '',
  traductions: { en: { titre: 'Moana' } },
} as Film;
const seances: Seance[] = [
  {
    id: 101,
    filmId: 1,
    date: demain,
    heure: '14:00',
    salle: 3,
    version: 'VO',
    placesOccupees: ['B4'],
  },
  { id: 102, filmId: 1, date: demain, heure: '21:00', salle: 3, version: 'VO', placesOccupees: [] },
];

// Guichet, page 2 : places, tarif de chaque place, encaissement et billets
describe('pages/GuichetVente', () => {
  let page: HTMLElement;
  let fixture: ReturnType<typeof TestBed.createComponent<GuichetVente>>;
  let vendreAuGuichet: ReturnType<typeof vi.fn>;

  const ouvrir = async (seanceId: string) => {
    fixture = TestBed.createComponent(GuichetVente);
    fixture.componentRef.setInput('seanceId', seanceId);
    page = fixture.nativeElement;
    await fixture.whenStable();
  };
  const siege = (place: string) =>
    page.querySelector<HTMLButtonElement>(`app-plan-salle .siege[title="${place}"]`)!;
  const tarif = (ligne: number, nom: string) =>
    [
      ...page.querySelectorAll('.tarif-place')[ligne].querySelectorAll<HTMLButtonElement>('.tarif'),
    ].find((b) => b.textContent?.trim() === nom)!;
  const cliquer = async (bouton: HTMLElement) => {
    bouton.click();
    await fixture.whenStable();
  };
  const total = () => page.querySelector('.recap__total span:last-child')?.textContent?.trim();

  beforeEach(async () => {
    langueActive.set('fr');
    vendreAuGuichet = vi.fn();
    const fauxCatalogue = {
      salle: signal({
        rangees: ['A', 'B'],
        placesParRangee: 4,
        alleesApres: [2],
        prixPlace: 12,
        prixEtudiant: 9,
        prixEnfant: 8,
        maxPlaces: 10,
      }),
      seance: (id: number) => seances.find((s) => s.id === id),
      film: (id: number) => (id === 1 ? vaiana : undefined),
      actualiserSeance: vi.fn().mockResolvedValue(undefined),
    };
    await TestBed.configureTestingModule({
      imports: [GuichetVente],
      providers: [
        provideRouter([]),
        { provide: Catalogue, useValue: fauxCatalogue },
        { provide: Api, useValue: { vendreAuGuichet } },
        { provide: Compte, useValue: { utilisateur: signal({ prenom: 'Accueil', nom: '' }) } },
      ],
    }).compileComponents();
  });

  it('ajoute les places au plein tarif, puis change le tarif de chacune', async () => {
    await ouvrir('101');
    expect(siege('B4').disabled).toBe(true); // déjà vendue
    await cliquer(siege('A1'));
    await cliquer(siege('A2'));
    expect(total()).toBe(formaterPrix(24));

    await cliquer(tarif(1, 'Étudiant'));
    expect(total()).toBe(formaterPrix(12 + 9));
    expect(tarif(1, 'Étudiant').getAttribute('aria-pressed')).toBe('true');

    await cliquer(tarif(0, '−12 ans'));
    expect(total()).toBe(formaterPrix(8 + 9));
  });

  it('pas de tarif −12 ans pour une séance après 20 h', async () => {
    await ouvrir('102');
    await cliquer(siege('A1'));
    expect(tarif(0, '−12 ans').disabled).toBe(true);
    expect(page.querySelector('.recap__note')?.textContent).toContain('après 20 h');
  });

  it('encaisse, puis montre un billet par place à imprimer, toujours en anglais', async () => {
    vendreAuGuichet.mockResolvedValue({
      id: 1795000000123,
      seanceId: 101,
      places: [
        { place: 'A1', tarif: 'plein', prix: 12 },
        { place: 'A2', tarif: 'etudiant', prix: 9 },
      ],
      total: 21,
    });
    await ouvrir('101');
    await cliquer(siege('A2'));
    await cliquer(siege('A1'));
    await cliquer(tarif(1, 'Étudiant'));
    await cliquer(page.querySelector<HTMLButtonElement>('.recap__bouton')!);

    expect(vendreAuGuichet).toHaveBeenCalledWith(101, [
      { place: 'A1', tarif: 'plein' },
      { place: 'A2', tarif: 'etudiant' },
    ]);
    expect(page.querySelector('.succes__total')?.textContent).toContain(formaterPrix(21));
    const billets = page.querySelectorAll('.billet');
    expect(billets.length).toBe(2);
    // Le site est en français, mais les billets sont imprimés en anglais
    const billet = billets[1];
    const texte = (selecteur: string) => billet.querySelector(selecteur)?.textContent?.trim();
    expect(texte('.billet__titre')).toBe('Moana');
    expect(texte('.billet__entree')).toBe('Admit one · 2 / 2');
    expect(texte('.billet__talon-place')).toBe('Seat A2');
    expect([...billet.querySelectorAll('dt')].map((e) => e.textContent?.trim())).toEqual([
      'Screen',
      'Seat',
      'Version',
      'Price',
    ]);
    expect([...billet.querySelectorAll('dd')].map((e) => e.textContent?.trim())).toEqual([
      '3',
      'A2',
      'Original',
      '9.000 TND Student',
    ]);
    expect(page.querySelector('.billets')?.getAttribute('lang')).toBe('en');
  });

  it('prévient si une place vient d’être vendue ailleurs', async () => {
    vendreAuGuichet.mockRejectedValue(
      new HttpErrorResponse({ status: 409, error: { placesPrises: ['A1'] } }),
    );
    await ouvrir('101');
    await cliquer(siege('A1'));
    await cliquer(page.querySelector<HTMLButtonElement>('.recap__bouton')!);
    expect(page.querySelector('.recap__erreur')?.textContent).toContain('A1');
    expect(page.querySelector('.billet')).toBeNull();
  });
});
