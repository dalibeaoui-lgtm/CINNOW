import { TestBed } from '@angular/core/testing';
import { Reservation } from '../models/reservation';
import { Utilisateur } from '../models/utilisateur';
import { Api } from './api';
import { Compte } from './compte';
import { Session } from './session';

const sarra: Utilisateur = {
  prenom: 'Sarra',
  nom: 'M',
  email: 'sarra@exemple.tn',
  telephone: '',
  versionPreferee: 'peu-importe',
  newsletter: false,
};
const billet: Reservation = { id: 7, seanceId: 1, places: ['E7'], snacks: [], total: 12 };

// Compte : la connexion passe par le serveur, qui renvoie le jeton, le profil et les billets
describe('services/Compte', () => {
  let compte: Compte;
  let session: Session;
  const fausseApi = {
    connexion: vi.fn(async () => ({ jeton: 'jeton-sarra', utilisateur: sarra })),
    moi: vi.fn(async () => ({ utilisateur: sarra, billets: [billet], commandes: [] })),
  };

  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: fausseApi }] });
    compte = TestBed.inject(Compte);
    session = TestBed.inject(Session);
  });

  it('se connecte, garde le jeton et charge les billets du compte', async () => {
    await compte.connexion('sarra@exemple.tn', 'secret123');
    expect(fausseApi.connexion).toHaveBeenCalledWith('sarra@exemple.tn', 'secret123');
    expect(session.jeton()).toBe('jeton-sarra');
    expect(compte.utilisateur()?.prenom).toBe('Sarra');
    expect(compte.billets()).toEqual([billet]);
  });

  it('ne garde jamais le mot de passe dans le navigateur', async () => {
    await compte.connexion('sarra@exemple.tn', 'secret123');
    TestBed.tick(); // laisse la session s'enregistrer dans le localStorage
    expect(JSON.stringify(localStorage)).not.toContain('secret123');
  });

  it('reste déconnecté si le mot de passe est refusé', async () => {
    fausseApi.connexion.mockRejectedValueOnce(new Error('401'));
    await expect(compte.connexion('sarra@exemple.tn', 'faux')).rejects.toThrow();
    expect(compte.utilisateur()).toBeNull();
  });

  it('oublie le compte et ses billets à la déconnexion', async () => {
    await compte.connexion('sarra@exemple.tn', 'secret123');
    compte.deconnexion();
    expect(session.jeton()).toBeNull();
    expect(compte.billets()).toEqual([]);
  });
});
