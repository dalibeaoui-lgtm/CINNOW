import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  ActivatedRouteSnapshot,
  RouterStateSnapshot,
  UrlTree,
  provideRouter,
} from '@angular/router';
import { reservePersonnel } from './acces-personnel';
import { Compte } from './compte';

// Accès aux pages du guichet : seulement un compte du personnel
describe('services/reservePersonnel', () => {
  const verifier = (utilisateur: object | null) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: Compte, useValue: { utilisateur: signal(utilisateur) } },
      ],
    });
    return TestBed.runInInjectionContext(() =>
      reservePersonnel({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    );
  };

  it('laisse entrer un compte du personnel', () => {
    expect(verifier({ prenom: 'Accueil', personnel: true })).toBe(true);
  });

  it('renvoie un spectateur ou un visiteur vers « Mon compte »', () => {
    const spectateur = verifier({ prenom: 'Sarra', personnel: false });
    expect(spectateur instanceof UrlTree && spectateur.toString()).toBe('/mon-compte');
    TestBed.resetTestingModule();
    const visiteur = verifier(null);
    expect(visiteur instanceof UrlTree && visiteur.toString()).toBe('/mon-compte');
  });
});
