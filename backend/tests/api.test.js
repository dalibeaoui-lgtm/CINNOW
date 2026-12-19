// Tests de l'API (outil de test intégré à Node.js, aucune dépendance à installer).
// Lancement : npm test (dans le dossier backend)
//
// Les tests utilisent la vraie base Neon, mais dans un SCHÉMA À PART (« test_… ») : une copie des
// tables, remplie avec les films et produits, puis effacée à la fin. Les réservations faites
// pendant les tests ne se mélangent donc jamais aux vraies.

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

const PORT = 3998;
const API = `http://localhost:${PORT}/api`;
const SCHEMA = `test_${Date.now()}`;
const dossier = join(import.meta.dirname, '..');
const env = { ...process.env, PORT: String(PORT), CINNOW_SCHEMA: SCHEMA };

// db.js lit CINNOW_SCHEMA au chargement : on le règle avant de l'importer
process.env.CINNOW_SCHEMA = SCHEMA;
const { pool, requete } = await import('../db.js');
let serveur;

// Requête vers l'API, avec le jeton de connexion si on en donne un
const envoyer = (methode, chemin, corps, jeton) =>
  fetch(`${API}${chemin}`, {
    method: methode,
    headers: {
      'Content-Type': 'application/json',
      ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}),
    },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
const post = (chemin, corps, jeton) => envoyer('POST', chemin, corps, jeton);

before(async () => {
  // 1. Crée le schéma de test et ses tables (le même installateur que pour la vraie base)
  const installation = spawnSync(process.execPath, ['installer.js'], { cwd: dossier, env });
  if (installation.status !== 0) throw new Error(String(installation.stderr));

  // 2. Démarre le serveur sur ce schéma, puis attend qu'il réponde
  serveur = spawn(process.execPath, ['serveur.js'], { cwd: dossier, env, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${API}/sante`)).ok) return;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error('Le serveur ne démarre pas');
});

after(async () => {
  serveur?.kill();
  await requete(`drop schema if exists ${SCHEMA} cascade`);
  await pool.end();
});

// Une séance future et une place libre, pour les tests de réservation
async function seanceLibre() {
  const seances = await (await fetch(`${API}/seances?filmId=1`)).json();
  const demain = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  return seances.find((s) => s.date >= demain);
}

// Crée un compte neuf et renvoie son jeton de connexion
let numeroCompte = 0;
async function nouveauCompte(prenom = 'Sarra', nom = 'Mejri') {
  const email = `test${++numeroCompte}@exemple.tn`;
  const reponse = await post('/comptes/inscription', {
    prenom,
    nom,
    email,
    motDePasse: 'secret123',
  });
  assert.equal(reponse.status, 201);
  return { email, jeton: (await reponse.json()).jeton };
}

// Un billet d'une séance d'hier (film 1) pour ce compte, écrit directement dans la base :
// impossible à créer par l'API, qui refuse les séances passées
async function billetPasse(jeton) {
  const moi = await (await envoyer('GET', '/comptes/moi', undefined, jeton)).json();
  const [{ id: utilisateurId }] = await requete('select id from utilisateurs where email = $1', [
    moi.utilisateur.email,
  ]);
  const seances = await (await fetch(`${API}/seances?filmId=1`)).json();
  const hier = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const passee = seances.find((s) => s.date === hier);
  const [billet] = await requete(
    `insert into reservations (seance_id, total, utilisateur_id) values ($1, 12, $2) returning id`,
    [passee.id, utilisateurId],
  );
  return billet.id;
}

describe('Catalogue', () => {
  it('GET /films renvoie les films avec leurs traductions anglaises', async () => {
    const films = await (await fetch(`${API}/films`)).json();
    assert.ok(films.length >= 9);
    assert.ok(films.every((f) => f.titre && f.traductions?.en?.synopsis));
    // Acteurs et mots-clés : utilisés par la recherche intelligente
    assert.ok(films.every((f) => Array.isArray(f.acteurs) && f.motsCles?.length));
  });

  it('GET /actualites renvoie les articles du plus récent au plus ancien, traduits', async () => {
    const articles = await (await fetch(`${API}/actualites`)).json();
    assert.ok(articles.length >= 3);
    assert.ok(articles.every((a) => a.titre && a.image && a.traductions?.en?.titre));
    const dates = articles.map((a) => a.date);
    assert.deepEqual(dates, [...dates].sort().reverse());
    assert.equal((await fetch(`${API}/actualites/999`)).status, 404);
  });

  it('un film « prochainement » passe tout seul à l’affiche le jour de sa sortie', async () => {
    const statut = async (id) => (await (await fetch(`${API}/films/${id}`)).json()).statut;
    // Midsommar (14) : sorti hier ; The Witch (15) : sort dans un mois
    await requete(`update films set date_sortie = current_date - 1 where id = 14`);
    await requete(`update films set date_sortie = current_date + 30 where id = 15`);
    assert.equal(await statut(14), 'a-l-affiche');
    assert.equal(await statut(15), 'prochainement');
  });

  it('GET /films/999 répond 404', async () => {
    assert.equal((await fetch(`${API}/films/999`)).status, 404);
  });

  it('GET /seances?filmId=1 ne renvoie que les séances de ce film', async () => {
    const seances = await (await fetch(`${API}/seances?filmId=1`)).json();
    assert.ok(seances.length > 0);
    assert.ok(seances.every((s) => s.filmId === 1));
  });
});

describe('Comptes (bcrypt + JWT)', () => {
  it('crée un compte, sans jamais garder le mot de passe en clair', async () => {
    const { email } = await nouveauCompte();
    const [{ mot_de_passe }] = await requete(
      'select mot_de_passe from utilisateurs where email = $1',
      [email],
    );
    assert.match(mot_de_passe, /^\$2[aby]\$10\$/); // empreinte bcrypt
    assert.ok(!mot_de_passe.includes('secret123'));
  });

  it('refuse un deuxième compte avec le même e-mail (409)', async () => {
    const { email } = await nouveauCompte();
    const reponse = await post('/comptes/inscription', {
      prenom: 'Autre',
      email: email.toUpperCase(),
      motDePasse: 'secret123',
    });
    assert.equal(reponse.status, 409);
  });

  it('refuse un mot de passe trop court', async () => {
    const reponse = await post('/comptes/inscription', {
      prenom: 'Sarra',
      email: 'court@exemple.tn',
      motDePasse: '123',
    });
    assert.equal(reponse.status, 400);
  });

  it('connecte avec le bon mot de passe seulement', async () => {
    const { email } = await nouveauCompte();
    assert.equal((await post('/comptes/connexion', { email, motDePasse: 'faux' })).status, 401);
    assert.equal(
      (await post('/comptes/connexion', { email: 'inconnu@exemple.tn', motDePasse: 'x' })).status,
      401,
    );
    const reponse = await post('/comptes/connexion', { email, motDePasse: 'secret123' });
    assert.equal(reponse.status, 200);
    const { jeton, utilisateur } = await reponse.json();
    assert.ok(jeton);
    assert.equal(utilisateur.email, email);
    assert.equal(utilisateur.motDePasse, undefined);
  });

  it('protège « Mon compte » : sans jeton ou avec un jeton falsifié → 401', async () => {
    const { jeton } = await nouveauCompte();
    assert.equal((await envoyer('GET', '/comptes/moi')).status, 401);
    const falsifie = jeton.slice(0, -4) + 'abcd';
    assert.equal((await envoyer('GET', '/comptes/moi', undefined, falsifie)).status, 401);
    assert.equal((await envoyer('GET', '/comptes/moi', undefined, jeton)).status, 200);
  });

  it('range les billets et commandes dans le compte qui les a achetés', async () => {
    const { jeton } = await nouveauCompte();
    const seance = await seanceLibre();
    await post('/reservations', { seanceId: seance.id, places: ['D1'] }, jeton);
    await post('/commandes', { articles: [{ produitId: 1, quantite: 2 }] }, jeton);
    const moi = await (await envoyer('GET', '/comptes/moi', undefined, jeton)).json();
    assert.deepEqual(moi.billets[0].places, ['D1']);
    assert.equal(moi.commandes[0].total, 15);
  });

  it('modifie le profil', async () => {
    const { jeton, email } = await nouveauCompte();
    const reponse = await envoyer(
      'PUT',
      '/comptes/moi',
      {
        prenom: 'Sarra',
        nom: 'M',
        email,
        telephone: '+216 20 000 000',
        versionPreferee: 'VO',
        newsletter: true,
      },
      jeton,
    );
    assert.equal(reponse.status, 200);
    assert.equal((await reponse.json()).versionPreferee, 'VO');
  });

  it('le compte de démonstration admin / admin existe, avec ses billets', async () => {
    const reponse = await post('/comptes/connexion', {
      email: 'admin@cinnow.tn',
      motDePasse: 'admin',
    });
    assert.equal(reponse.status, 200);
    const { jeton } = await reponse.json();
    const moi = await (await envoyer('GET', '/comptes/moi', undefined, jeton)).json();
    assert.equal(moi.billets.length, 3);
  });
});

describe('Réservations', () => {
  it('accepte une réservation et calcule le prix lui-même', async () => {
    const seance = await seanceLibre();
    const reponse = await post('/reservations', {
      seanceId: seance.id,
      places: ['A1', 'A2'],
      snacks: [{ produitId: 1, quantite: 1 }], // popcorn moyen à 7,5 DT
      total: 1, // valeur trichée : le serveur doit l'ignorer
    });
    assert.equal(reponse.status, 201);
    const reservation = await reponse.json();
    assert.equal(reservation.total, 2 * 12 + 7.5);
  });

  it('refuse de vendre deux fois la même place (409)', async () => {
    const seance = await seanceLibre();
    await post('/reservations', { seanceId: seance.id, places: ['C5'] });
    const deuxieme = await post('/reservations', { seanceId: seance.id, places: ['C5'] });
    assert.equal(deuxieme.status, 409);
    assert.deepEqual((await deuxieme.json()).placesPrises, ['C5']);
  });

  it('marque les places réservées comme occupées', async () => {
    const seance = await seanceLibre();
    await post('/reservations', { seanceId: seance.id, places: ['H14'] });
    const aJour = await (await fetch(`${API}/seances/${seance.id}`)).json();
    assert.ok(aJour.placesOccupees.includes('H14'));
  });

  it('refuse une place qui n’existe pas', async () => {
    const seance = await seanceLibre();
    assert.equal(
      (await post('/reservations', { seanceId: seance.id, places: ['Z99'] })).status,
      400,
    );
  });

  it('accepte le panier de la boutique (poster compris) avec les places, en un seul total', async () => {
    const seance = await seanceLibre();
    const reponse = await post('/reservations', {
      seanceId: seance.id,
      places: ['B1'],
      snacks: [
        { produitId: 1, quantite: 2 },
        { produitId: 7, quantite: 1 },
      ],
    });
    assert.equal(reponse.status, 201);
    const { snacks, total } = await reponse.json();
    const [popcorn, poster] = snacks.map((l) => l.produit);
    assert.equal(poster.categorie, 'poster');
    assert.equal(total, 12 + 2 * popcorn.prix + poster.prix);
  });

  it('refuse un produit inconnu dans une réservation', async () => {
    const seance = await seanceLibre();
    const reponse = await post('/reservations', {
      seanceId: seance.id,
      places: ['B2'],
      snacks: [{ produitId: 99999, quantite: 1 }],
    });
    assert.equal(reponse.status, 400);
  });

  it('annule SA réservation et libère ses places (pas celle d’un autre compte)', async () => {
    const proprietaire = await nouveauCompte();
    const autre = await nouveauCompte('Ali', 'B');
    const seance = await seanceLibre();
    const reservation = await (
      await post('/reservations', { seanceId: seance.id, places: ['G3', 'G4'] }, proprietaire.jeton)
    ).json();
    const annuler = (jeton) =>
      envoyer('DELETE', `/reservations/${reservation.id}`, undefined, jeton);

    assert.equal((await annuler()).status, 401); // pas connecté
    assert.equal((await annuler(autre.jeton)).status, 404); // pas son billet

    const reponse = await annuler(proprietaire.jeton);
    assert.equal(reponse.status, 200);
    assert.equal((await reponse.json()).rembourse, 24);

    const aJour = await (await fetch(`${API}/seances/${seance.id}`)).json();
    assert.ok(!aJour.placesOccupees.includes('G3') && !aJour.placesOccupees.includes('G4'));
    assert.equal((await annuler(proprietaire.jeton)).status, 404);
  });

  it('refuse d’annuler moins de 2 h avant la séance (409)', async () => {
    const { jeton } = await nouveauCompte();
    const billet = await billetPasse(jeton);
    assert.equal(
      (await envoyer('DELETE', `/reservations/${billet}`, undefined, jeton)).status,
      409,
    );
  });
});

describe('Avis et contact', () => {
  it('note un film vu avec son billet, puis modifie et supprime son avis', async () => {
    const { jeton } = await nouveauCompte('Sarra', 'Mejri');
    const autre = await nouveauCompte('Ali', 'B');
    const billetId = await billetPasse(jeton);
    const notes = { filmId: 1, billetId, noteFilm: 2, noteService: 3 };

    assert.equal((await post('/avis', notes)).status, 401); // pas connecté
    assert.equal((await post('/avis', notes, autre.jeton)).status, 403); // billet d'un autre
    assert.equal((await post('/avis', { ...notes, filmId: 2 }, jeton)).status, 403); // autre film

    const publie = await post('/avis', { ...notes, auteur: 'Faux nom' }, jeton);
    assert.equal(publie.status, 201);
    const avis = await publie.json();
    assert.equal(avis.auteur, 'Sarra M.'); // le nom vient du compte, pas de la requête
    assert.equal((await post('/avis', notes, jeton)).status, 409); // séance déjà notée

    // Modifier l'avis d'un autre : refusé
    const modif = { noteFilm: 5, noteService: 4, commentaire: ' Revu, excellent ! ' };
    assert.equal((await envoyer('PUT', `/avis/${avis.id}`, modif, autre.jeton)).status, 403);

    const modifie = await envoyer('PUT', `/avis/${avis.id}`, modif, jeton);
    assert.equal(modifie.status, 200);
    const corps = await modifie.json();
    assert.deepEqual(
      [corps.noteFilm, corps.noteService, corps.commentaire],
      [5, 4, 'Revu, excellent !'],
    );

    assert.equal(
      (await envoyer('PUT', `/avis/${avis.id}`, { noteFilm: 0, noteService: 4 }, jeton)).status,
      400,
    );
    assert.equal((await envoyer('DELETE', `/avis/${avis.id}`, undefined, jeton)).status, 204);
    const restants = await (await fetch(`${API}/avis`)).json();
    assert.ok(!restants.some((a) => a.id === avis.id));
  });

  it('refuse de noter une séance qui n’a pas encore eu lieu', async () => {
    const { jeton } = await nouveauCompte();
    const seance = await seanceLibre();
    const billet = await (
      await post('/reservations', { seanceId: seance.id, places: ['F1'] }, jeton)
    ).json();
    const reponse = await post(
      '/avis',
      { filmId: 1, billetId: billet.id, noteFilm: 4, noteService: 4 },
      jeton,
    );
    assert.equal(reponse.status, 403);
  });

  it('refuse une note en dehors de 1 à 5', async () => {
    const { jeton } = await nouveauCompte();
    const billetId = await billetPasse(jeton);
    const reponse = await post(
      '/avis',
      { filmId: 1, billetId, noteFilm: 9, noteService: 3 },
      jeton,
    );
    assert.equal(reponse.status, 400);
  });

  it('enregistre un message de contact correct', async () => {
    const reponse = await post('/messages', {
      nom: 'Sarra',
      email: 'sarra@exemple.com',
      sujet: 'autre',
      message: 'Bonjour, ceci est un message de test.',
    });
    assert.equal(reponse.status, 201);
  });

  it('refuse un message de contact avec un sujet inconnu', async () => {
    const reponse = await post('/messages', {
      nom: 'Sarra',
      email: 'sarra@exemple.com',
      sujet: 'pirate',
      message: 'Bonjour, ceci est un message de test.',
    });
    assert.equal(reponse.status, 400);
  });

  it('répond proprement à un JSON mal formé', async () => {
    const reponse = await fetch(`${API}/avis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{oups',
    });
    assert.equal(reponse.status, 400);
  });
});

describe('Guichet (personnel du cinéma)', () => {
  // Le compte du personnel de démonstration, créé par installer.js
  const jetonGuichet = async () => {
    const reponse = await post('/comptes/connexion', {
      email: 'guichet@cinnow.com',
      motDePasse: 'guichet',
    });
    assert.equal(reponse.status, 200);
    const { jeton, utilisateur } = await reponse.json();
    assert.equal(utilisateur.personnel, true);
    return jeton;
  };
  // Une séance future (demain ou après) avant ou après 20 h
  const seanceFuture = async (avant20h) => {
    const seances = await (await fetch(`${API}/seances`)).json();
    const demain = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    return seances.find(
      (s) => s.date >= demain && s.heure < '20:00' === avant20h && !s.placesOccupees.length,
    );
  };
  const vendre = (jeton, corps) => post('/guichet/ventes', corps, jeton);

  it('un spectateur n’est pas du personnel', async () => {
    const { jeton } = await nouveauCompte();
    const moi = await (await envoyer('GET', '/comptes/moi', undefined, jeton)).json();
    assert.equal(moi.utilisateur.personnel, false);
  });

  it('personne ne peut créer ou prendre une adresse @cinnow.com depuis le site (403)', async () => {
    const inscription = await post('/comptes/inscription', {
      prenom: 'Faux',
      email: 'faux@cinnow.com',
      motDePasse: 'secret123',
    });
    assert.equal(inscription.status, 403);

    const { jeton } = await nouveauCompte();
    const profil = await envoyer(
      'PUT',
      '/comptes/moi',
      {
        prenom: 'Sarra',
        nom: 'Mejri',
        email: 'Sarra@CINNOW.com',
        telephone: '',
        versionPreferee: 'VF',
        newsletter: false,
      },
      jeton,
    );
    assert.equal(profil.status, 403);
  });

  it('refuse la vente sans compte (401) ou avec un compte de spectateur (403)', async () => {
    const seance = await seanceFuture(true);
    const corps = { seanceId: seance.id, places: [{ place: 'A1', tarif: 'plein' }] };
    assert.equal((await vendre(undefined, corps)).status, 401);
    const { jeton } = await nouveauCompte();
    assert.equal((await vendre(jeton, corps)).status, 403);
  });

  it('vend des places à des tarifs différents et calcule le total lui-même', async () => {
    const jeton = await jetonGuichet();
    const seance = await seanceFuture(true);
    const reponse = await vendre(jeton, {
      seanceId: seance.id,
      places: [
        { place: 'C5', tarif: 'plein', prix: 0 }, // le prix envoyé par le site est ignoré
        { place: 'C6', tarif: 'etudiant' },
        { place: 'C7', tarif: 'enfant' },
      ],
    });
    assert.equal(reponse.status, 201);
    const vente = await reponse.json();
    assert.equal(vente.total, 12 + 9 + 8);
    assert.deepEqual(
      vente.places.map((p) => [p.place, p.prix]),
      [
        ['C5', 12],
        ['C6', 9],
        ['C7', 8],
      ],
    );

    // Les places sont prises pour tout le monde, avec leur tarif et le vendeur enregistrés
    const aJour = await (await fetch(`${API}/seances/${seance.id}`)).json();
    assert.ok(['C5', 'C6', 'C7'].every((p) => aJour.placesOccupees.includes(p)));
    const lignes = await requete(
      `select p.tarif, u.email from places_reservees p
       join reservations r on r.id = p.reservation_id join utilisateurs u on u.id = r.vendeur_id
       where r.id = $1 order by p.place`,
      [vente.id],
    );
    assert.deepEqual(
      lignes.map((l) => l.tarif),
      ['plein', 'etudiant', 'enfant'],
    );
    assert.ok(lignes.every((l) => l.email === 'guichet@cinnow.com'));

    // Une place déjà vendue ne peut pas l'être une deuxième fois
    const encore = await vendre(jeton, {
      seanceId: seance.id,
      places: [{ place: 'C6', tarif: 'plein' }],
    });
    assert.equal(encore.status, 409);
  });

  it('refuse le tarif moins de 12 ans après 20 h, et un tarif inconnu', async () => {
    const jeton = await jetonGuichet();
    const soir = await seanceFuture(false);
    const enfant = await vendre(jeton, {
      seanceId: soir.id,
      places: [{ place: 'D1', tarif: 'enfant' }],
    });
    assert.equal(enfant.status, 400);
    const inconnu = await vendre(jeton, {
      seanceId: soir.id,
      places: [{ place: 'D1', tarif: 'gratuit' }],
    });
    assert.equal(inconnu.status, 400);
  });

  // ---------- Historique des billets ----------
  const billets = async (jeton, periode = 'a-venir') =>
    (await envoyer('GET', `/guichet/billets?periode=${periode}`, undefined, jeton)).json();
  const annuler = (jeton, reservationId, place) =>
    envoyer('DELETE', `/guichet/billets/${reservationId}/${place}`, undefined, jeton);

  it('réserve l’historique des billets au personnel (401 sans compte, 403 pour un spectateur)', async () => {
    assert.equal((await fetch(`${API}/guichet/billets`)).status, 401);
    const { jeton } = await nouveauCompte();
    assert.equal((await envoyer('GET', '/guichet/billets', undefined, jeton)).status, 403);
    assert.equal((await annuler(jeton, 1, 'A1')).status, 403);
  });

  it('l’historique montre les billets en ligne et au comptoir, avec le client et le film', async () => {
    const jetonPersonnel = await jetonGuichet();
    const seance = await seanceFuture(true);
    const { jeton } = await nouveauCompte('Amira', 'Trabelsi');
    const enLigne = await (
      await post('/reservations', { seanceId: seance.id, places: ['B2'] }, jeton)
    ).json();
    const auComptoir = await (
      await vendre(jetonPersonnel, {
        seanceId: seance.id,
        places: [{ place: 'B3', tarif: 'etudiant' }],
      })
    ).json();

    const liste = await billets(jetonPersonnel);
    const b2 = liste.find((b) => b.reservationId === enLigne.id);
    assert.equal(b2.place, 'B2');
    assert.equal(b2.salle, seance.salle);
    assert.equal(b2.client.prenom, 'Amira');
    assert.equal(b2.vendeur, null);
    assert.equal(typeof b2.titre, 'string');
    const b3 = liste.find((b) => b.reservationId === auComptoir.id);
    assert.deepEqual([b3.place, b3.tarif, b3.prix, b3.client], ['B3', 'etudiant', 9, null]);
    assert.equal(b3.vendeur, 'Accueil');
    assert.ok(liste.every((b) => !b.passee));
  });

  it('annule un billet : la place se libère, le total baisse, la dernière place annule la réservation', async () => {
    const jeton = await jetonGuichet();
    const seance = await seanceFuture(true);
    const vente = await (
      await vendre(jeton, {
        seanceId: seance.id,
        places: [
          { place: 'G1', tarif: 'plein' },
          { place: 'G2', tarif: 'etudiant' },
        ],
      })
    ).json();

    const premiere = await annuler(jeton, vente.id, 'g2'); // minuscule acceptée
    assert.equal(premiere.status, 200);
    assert.deepEqual(await premiere.json(), {
      annule: 'G2',
      reservationId: vente.id,
      reservationAnnulee: false,
      rembourse: 9,
    });
    const aJour = await (await fetch(`${API}/seances/${seance.id}`)).json();
    assert.ok(!aJour.placesOccupees.includes('G2'));
    assert.ok(aJour.placesOccupees.includes('G1'));
    const [{ total }] = await requete('select total from reservations where id = $1', [vente.id]);
    assert.equal(total, 12);

    const derniere = await (await annuler(jeton, vente.id, 'G1')).json();
    assert.equal(derniere.reservationAnnulee, true);
    assert.equal(derniere.rembourse, 12);
    // La réservation est gardée (annulée), avec tout ce qui a été remboursé
    const [reservation] = await requete(
      'select total, rembourse, annulee_le from reservations where id = $1',
      [vente.id],
    );
    assert.deepEqual([reservation.total, reservation.rembourse], [0, 21]);
    assert.ok(reservation.annulee_le);
    assert.equal((await annuler(jeton, vente.id, 'G1')).status, 404);

    // L'historique montre les deux billets comme annulés, au prix de leur tarif
    const annules = (await billets(jeton)).filter((b) => b.reservationId === vente.id);
    assert.deepEqual(
      annules.map((b) => [b.place, b.prix, Boolean(b.annuleLe)]),
      [
        ['G1', 12, true],
        ['G2', 9, true],
      ],
    );
  });

  it('un billet en ligne annulé au guichet reste dans « Mon compte », marqué annulé par le cinéma', async () => {
    const jetonPersonnel = await jetonGuichet();
    const seance = await seanceFuture(true);
    const { jeton } = await nouveauCompte();
    const achat = await (
      await post(
        '/reservations',
        { seanceId: seance.id, places: ['E3', 'E4'], snacks: [{ produitId: 1, quantite: 1 }] },
        jeton,
      )
    ).json(); // 2 × 12 + popcorn 7,5 = 31,5 DT
    const monBillet = async () =>
      (await (await envoyer('GET', '/comptes/moi', undefined, jeton)).json()).billets.find(
        (b) => b.id === achat.id,
      );

    // Une place sur deux : le billet reste valable pour l'autre
    await annuler(jetonPersonnel, achat.id, 'E4');
    let billet = await monBillet();
    assert.deepEqual(
      [billet.places, billet.placesAnnulees, billet.total, billet.rembourse, billet.annulee],
      [['E3'], ['E4'], 19.5, 12, false],
    );

    // La dernière : toute la réservation est annulée, snacks compris
    const derniere = await (await annuler(jetonPersonnel, achat.id, 'E3')).json();
    assert.equal(derniere.rembourse, 19.5);
    billet = await monBillet();
    assert.deepEqual(
      [billet.places, billet.placesAnnulees, billet.total, billet.rembourse, billet.annulee],
      [[], ['E3', 'E4'], 0, 31.5, true],
    );
    assert.equal(billet.snacks.length, 1); // on voit encore ce qui avait été commandé
    // Le spectateur ne peut plus l'annuler lui-même
    assert.equal(
      (await envoyer('DELETE', `/reservations/${achat.id}`, undefined, jeton)).status,
      409,
    );
  });

  it('refuse un avis avec un billet annulé par le cinéma', async () => {
    const { jeton } = await nouveauCompte();
    const billetId = await billetPasse(jeton);
    await requete('update reservations set annulee_le = now() where id = $1', [billetId]);
    const reponse = await post(
      '/avis',
      { filmId: 1, billetId, noteFilm: 5, noteService: 5, commentaire: '' },
      jeton,
    );
    assert.equal(reponse.status, 403);
  });

  it('refuse d’annuler le billet d’une séance déjà passée (410)', async () => {
    const { jeton } = await nouveauCompte();
    const reservationId = await billetPasse(jeton);
    await requete(
      `insert into places_reservees (seance_id, place, reservation_id)
       select seance_id, 'A1', id from reservations where id = $1`,
      [reservationId],
    );
    const jetonPersonnel = await jetonGuichet();
    const passes = await billets(jetonPersonnel, 'passees');
    assert.ok(passes.some((b) => b.reservationId === reservationId && b.passee));
    assert.equal((await annuler(jetonPersonnel, reservationId, 'A1')).status, 410);
  });
});

// Le vrai modèle d'IA tourne (téléchargé dans backend/.modeles au premier lancement) :
// ces tests prennent quelques secondes de plus, le temps qu'il calcule les films.
describe('Recherche intelligente', () => {
  const chercher = async (q) => {
    const reponse = await fetch(`${API}/recherche?q=${encodeURIComponent(q)}`);
    return { statut: reponse.status, corps: await reponse.json() };
  };

  it('retrouve un film à partir d’une description', { timeout: 600_000 }, async () => {
    const { statut, corps } = await chercher('un prof seul dans l’espace');
    assert.equal(statut, 200);
    assert.equal(corps[0].id, 3); // Project Hail Mary
  });

  it('comprend aussi l’anglais', async () => {
    const { corps } = await chercher('a jazz pianist falls in love with an actress');
    assert.equal(corps[0].id, 6); // La La Land
  });

  it('retrouve les films d’un acteur', async () => {
    const { corps } = await chercher('le film avec Zendaya');
    assert.deepEqual(
      corps.map((f) => f.id).sort((a, b) => a - b),
      [1, 2, 10, 19],
    );
  });

  it('ne propose rien pour une phrase sans rapport', async () => {
    const { corps } = await chercher('recette de pizza margherita');
    assert.deepEqual(corps, []);
  });

  it('refuse une question trop courte ou trop longue (400)', async () => {
    assert.equal((await chercher('ab')).statut, 400);
    assert.equal((await chercher('x'.repeat(201))).statut, 400);
    assert.equal((await fetch(`${API}/recherche`)).status, 400);
  });
});
