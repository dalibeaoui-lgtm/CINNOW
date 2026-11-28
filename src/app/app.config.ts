import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';

import { routes } from './app.routes';
import { AvisService } from './services/avis';
import { Catalogue } from './services/catalogue';
import { Compte } from './services/compte';
import { ajouterJeton } from './services/jeton';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      // Les paramètres de l'adresse (ex. le « :id » de /film/:id) arrivent dans les input() des pages
      withComponentInputBinding(),
      // Chaque nouvelle page s'ouvre en haut ; le bouton « retour » revient où on était
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
    ),
    // Requêtes HTTP vers l'API (dossier backend/), avec le jeton de connexion si on est connecté
    provideHttpClient(withFetch(), withInterceptors([ajouterJeton])),
    // Avant d'afficher la première page : charger films, séances, produits, avis
    // et, si on est connecté, son compte (billets, commandes) depuis le serveur
    provideAppInitializer(() =>
      Promise.all([
        inject(Catalogue).charger(),
        inject(AvisService).charger(),
        inject(Compte).charger(),
      ]),
    ),
  ],
};
