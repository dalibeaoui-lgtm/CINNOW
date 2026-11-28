import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { Session } from './session';

// Intercepteur : ajoute le jeton de connexion (JWT) à chaque requête vers l'API, si le spectateur
// est connecté. Le serveur sait ainsi qui réserve, qui annule, qui note un film.
// Si le serveur répond 401 (jeton expiré ou refusé), on déconnecte : il faudra se reconnecter.
export const ajouterJeton: HttpInterceptorFn = (requete, suivant) => {
  const session = inject(Session);
  const jeton = session.jeton();
  if (!jeton || !requete.url.startsWith('/api/')) return suivant(requete);

  return suivant(requete.clone({ setHeaders: { Authorization: `Bearer ${jeton}` } })).pipe(
    tap({
      error: (erreur: unknown) => {
        if (erreur instanceof HttpErrorResponse && erreur.status === 401) session.fermer();
      },
    }),
  );
};
