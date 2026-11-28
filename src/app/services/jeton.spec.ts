import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { Utilisateur } from '../models/utilisateur';
import { ajouterJeton } from './jeton';
import { Session } from './session';

const sarra: Utilisateur = {
  prenom: 'Sarra',
  nom: 'M',
  email: 'sarra@exemple.tn',
  telephone: '',
  versionPreferee: 'peu-importe',
  newsletter: false,
};

// Intercepteur : le jeton de connexion part avec chaque requête vers l'API
describe('services/jeton (intercepteur)', () => {
  let http: HttpClient;
  let serveur: HttpTestingController;
  let session: Session;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([ajouterJeton])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    serveur = TestBed.inject(HttpTestingController);
    session = TestBed.inject(Session);
  });

  afterEach(() => serveur.verify());

  it('n’ajoute rien quand personne n’est connecté', () => {
    firstValueFrom(http.get('/api/films'));
    expect(serveur.expectOne('/api/films').request.headers.has('Authorization')).toBe(false);
  });

  it('ajoute « Bearer <jeton> » aux requêtes vers l’API', () => {
    session.ouvrir('abc.def.ghi', sarra);
    firstValueFrom(http.get('/api/comptes/moi'));
    const requete = serveur.expectOne('/api/comptes/moi').request;
    expect(requete.headers.get('Authorization')).toBe('Bearer abc.def.ghi');
  });

  it('n’envoie jamais le jeton à un autre site', () => {
    session.ouvrir('abc.def.ghi', sarra);
    firstValueFrom(http.get('https://exemple.com/api/x'));
    const requete = serveur.expectOne('https://exemple.com/api/x').request;
    expect(requete.headers.has('Authorization')).toBe(false);
  });

  it('déconnecte si le serveur refuse le jeton (401)', async () => {
    session.ouvrir('jeton.expire.xx', sarra);
    const reponse = firstValueFrom(http.get('/api/comptes/moi'));
    serveur
      .expectOne('/api/comptes/moi')
      .flush({ message: 'expiré' }, { status: 401, statusText: 'Unauthorized' });
    await expect(reponse).rejects.toBeTruthy();
    expect(session.donnees()).toBeNull();
  });

  it('reste connecté pour une autre erreur (ex. 409 place prise)', async () => {
    session.ouvrir('abc.def.ghi', sarra);
    const reponse = firstValueFrom(http.post('/api/reservations', {}));
    serveur
      .expectOne('/api/reservations')
      .flush({ message: 'prise' }, { status: 409, statusText: 'Conflict' });
    await expect(reponse).rejects.toBeTruthy();
    expect(session.donnees()?.utilisateur.prenom).toBe('Sarra');
  });
});
