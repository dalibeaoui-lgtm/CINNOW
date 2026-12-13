import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Compte } from './compte';

// Pages du guichet : seulement pour un compte du personnel (e-mail en @cinnow.com).
// Sinon, on envoie vers « Mon compte » pour se connecter.
// Ce n'est qu'un confort d'affichage : la vraie protection est sur le serveur, qui refuse
// toute vente qui ne vient pas d'un compte du personnel (voir backend/routes/guichet.js).
export const reservePersonnel: CanActivateFn = () =>
  inject(Compte).utilisateur()?.personnel ? true : inject(Router).createUrlTree(['/mon-compte']);
