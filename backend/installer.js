// Prépare la base de données :
//   1. crée les tables (schema.sql) si elles n'existent pas ;
//   2. copie le contenu de backend/donnees/*.json (films, produits, actualités, salle, avis d'exemple) ;
//   3. reprend, une fois, ce que les visiteurs avaient créé avant la base (backend/stockage/*.json) ;
//   4. crée, une fois, le compte de démonstration admin / admin, avec quelques billets.
//
// npm run db:installer          → sans rien effacer (à relancer après avoir modifié films.json…)
// npm run db:reinitialiser      → efface toutes les tables puis réinstalle (repartir de zéro)

import bcrypt from 'bcryptjs';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA, pool, requete, transaction } from './db.js';
import { enregistrerReservation, lireArticles, totalArticles } from './routes/achats.js';
import { lireSalle } from './routes/catalogue.js';
import { EN_SALLE, preparerProgramme, seanceDepuisNumero } from './seances.js';

const dossier = dirname(fileURLToPath(import.meta.url));
const lireJson = (chemin) => JSON.parse(readFileSync(join(dossier, chemin), 'utf8'));
const TABLES = [
  'utilisateurs',
  'messages',
  'avis',
  'commande_articles',
  'commandes',
  'reservation_snacks',
  'places_annulees',
  'places_reservees',
  'reservations',
  'seances',
  'actualites',
  'salle',
  'produits',
  'films',
];

const reinitialiser = process.argv.includes('--reinitialiser');

try {
  if (SCHEMA) await requete(`create schema if not exists ${SCHEMA}`);
  if (reinitialiser) {
    await requete(`drop table if exists ${TABLES.join(', ')} cascade`);
    console.log('Tables effacées.');
  }
  await requete(readFileSync(join(dossier, 'schema.sql'), 'utf8'));
  console.log('Tables prêtes.');

  await copierDonnees();
  await preparerProgramme();
  console.log('Programme des séances prêt.');
  if (!SCHEMA) await reprendreStockage(); // pas pour la base de test
  await creerCompteDeDemo();
  await creerCompteGuichet();
  console.log('Base de données prête.');
} catch (erreur) {
  console.error('Échec :', erreur.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}

// ---------- 2. Contenu du site : les fichiers JSON font foi (une modification y est recopiée) ----------
async function copierDonnees() {
  await transaction(async (client) => {
    for (const f of lireJson('donnees/films.json')) {
      await client.query(
        `insert into films (id, titre, realisateur, duree, genre, synopsis, affiche, photo,
                            bande_annonce, note, statut, a_la_une, date_sortie, traductions,
                            acteurs, mots_cles)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
         on conflict (id) do update set titre = excluded.titre, realisateur = excluded.realisateur,
           duree = excluded.duree, genre = excluded.genre, synopsis = excluded.synopsis,
           affiche = excluded.affiche, photo = excluded.photo, bande_annonce = excluded.bande_annonce,
           note = excluded.note, statut = excluded.statut, a_la_une = excluded.a_la_une,
           date_sortie = excluded.date_sortie,
           traductions = excluded.traductions, acteurs = excluded.acteurs,
           mots_cles = excluded.mots_cles`,
        [
          f.id,
          f.titre,
          f.realisateur,
          f.duree,
          f.genre,
          f.synopsis,
          f.affiche,
          f.photo ?? null,
          f.bandeAnnonce,
          f.note ?? null,
          f.statut,
          f.aLaUne ?? false,
          f.dateSortie,
          f.traductions ?? {},
          f.acteurs ?? [],
          f.motsCles ?? [],
        ],
      );
    }

    for (const p of lireJson('donnees/produits.json')) {
      await client.query(
        `insert into produits (id, nom, description, prix, categorie, image, traductions)
         values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (id) do update set nom = excluded.nom, description = excluded.description,
           prix = excluded.prix, categorie = excluded.categorie, image = excluded.image,
           traductions = excluded.traductions`,
        [p.id, p.nom, p.description, p.prix, p.categorie, p.image ?? '', p.traductions ?? {}],
      );
    }

    const s = lireJson('donnees/salle.json');
    await client.query(
      `insert into salle (id, rangees, places_par_rangee, allees_apres, prix_place, prix_etudiant,
                         prix_enfant, max_places)
       values (1, $1, $2, $3, $4, $5, $6, $7)
       on conflict (id) do update set rangees = excluded.rangees,
         places_par_rangee = excluded.places_par_rangee, allees_apres = excluded.allees_apres,
         prix_place = excluded.prix_place, prix_etudiant = excluded.prix_etudiant,
         prix_enfant = excluded.prix_enfant, max_places = excluded.max_places`,
      [
        s.rangees,
        s.placesParRangee,
        s.alleesApres,
        s.prixPlace,
        s.prixEtudiant,
        s.prixEnfant,
        s.maxPlaces,
      ],
    );

    for (const a of lireJson('donnees/actualites.json')) {
      await client.query(
        `insert into actualites (id, categorie, date, a_la_une, titre, chapo, paragraphes, image,
                                 film_id, traductions)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         on conflict (id) do update set categorie = excluded.categorie, date = excluded.date,
           a_la_une = excluded.a_la_une, titre = excluded.titre, chapo = excluded.chapo,
           paragraphes = excluded.paragraphes, image = excluded.image, film_id = excluded.film_id,
           traductions = excluded.traductions`,
        [
          a.id,
          a.categorie,
          a.date,
          a.aLaUne ?? false,
          a.titre,
          a.chapo,
          a.paragraphes,
          a.image,
          a.filmId ?? null,
          a.traductions ?? {},
        ],
      );
    }

    // Avis d'exemple : ajoutés une seule fois (un visiteur peut en avoir publié d'autres depuis)
    for (const a of lireJson('donnees/avis.json')) {
      await client.query(
        `insert into avis (id, film_id, auteur, note_film, note_service, commentaire, date)
         values ($1, $2, $3, $4, $5, $6, $7) on conflict (id) do nothing`,
        [a.id, a.filmId, a.auteur, a.noteFilm, a.noteService, a.commentaire ?? '', a.date],
      );
    }
  });
  console.log('Films, produits, salle, actualités et avis d’exemple copiés.');
}

// ---------- 3. Données créées avant la base (fichiers backend/stockage/*.json) ----------
async function reprendreStockage() {
  const lire = (nom) => {
    const chemin = join(dossier, 'stockage', `${nom}.json`);
    return existsSync(chemin) ? JSON.parse(readFileSync(chemin, 'utf8')) : [];
  };
  const seancesConnues = new Set((await requete('select id from seances')).map((s) => s.id));
  const sallesDesFilms = new Map(
    (await requete('select distinct film_id, salle from seances')).map((s) => [s.film_id, s.salle]),
  );
  let reprises = 0;
  let ignorees = 0;

  await transaction(async (client) => {
    for (const r of lire('reservations')) {
      // Séance absente du programme actuel (programme calculé autrement avant la base) :
      // son numéro contient le film, la date et l'heure, on la recrée à l'identique
      if (!seancesConnues.has(r.seanceId)) {
        const s = seanceDepuisNumero(r.seanceId);
        if (!s || !sallesDesFilms.has(s.filmId)) {
          ignorees++;
          continue;
        }
        await client.query(
          `insert into seances (id, film_id, date, heure, version, salle)
           values ($1, $2, $3, $4, $5, $6) on conflict (id) do nothing`,
          [r.seanceId, s.filmId, s.date, s.heure, s.version, sallesDesFilms.get(s.filmId)],
        );
        seancesConnues.add(r.seanceId);
      }
      const { rowCount } = await client.query(
        `insert into reservations (id, seance_id, total) values ($1, $2, $3)
         on conflict (id) do nothing`,
        [r.id, r.seanceId, r.total],
      );
      if (!rowCount) continue; // déjà reprise
      for (const place of r.places) {
        await client.query(
          `insert into places_reservees (seance_id, place, reservation_id) values ($1, $2, $3)
           on conflict do nothing`,
          [r.seanceId, place, r.id],
        );
      }
      for (const l of r.snacks ?? []) {
        await client.query(
          `insert into reservation_snacks (reservation_id, produit_id, quantite, prix_unitaire)
           values ($1, $2, $3, $4) on conflict do nothing`,
          [r.id, l.produit.id, l.quantite, l.produit.prix],
        );
      }
      reprises++;
    }

    for (const c of lire('commandes')) {
      const { rowCount } = await client.query(
        `insert into commandes (id, total, date) values ($1, $2, $3) on conflict (id) do nothing`,
        [c.id, c.total, c.date],
      );
      if (!rowCount) continue;
      for (const l of c.articles) {
        await client.query(
          `insert into commande_articles (commande_id, produit_id, quantite, prix_unitaire)
           values ($1, $2, $3, $4) on conflict do nothing`,
          [c.id, l.produit.id, l.quantite, l.produit.prix],
        );
      }
      reprises++;
    }

    for (const a of lire('avis')) {
      const { rowCount } = await client.query(
        `insert into avis (id, film_id, billet_id, auteur, note_film, note_service, commentaire,
                           date, modifie_le)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict do nothing`,
        [
          a.id,
          a.filmId,
          a.billetId ?? null,
          a.auteur,
          a.noteFilm,
          a.noteService,
          a.commentaire ?? '',
          a.date,
          a.modifieLe ?? null,
        ],
      );
      reprises += rowCount;
    }

    for (const m of lire('messages')) {
      const { rowCount } = await client.query(
        `insert into messages (id, nom, email, sujet, message, date)
         values ($1, $2, $3, $4, $5, $6) on conflict (id) do nothing`,
        [m.id, m.nom, m.email, m.sujet, m.message, m.date],
      );
      reprises += rowCount;
    }
  });
  if (reprises || ignorees) {
    console.log(
      `Données des visiteurs reprises de backend/stockage : ${reprises}` +
        (ignorees
          ? ` (${ignorees} réservation(s) d’un film qui n’est plus à l’affiche ignorée(s))`
          : ''),
    );
  }
}

// ---------- 4. Compte de démonstration ----------
// E-mail « admin@cinnow.tn » (sur le site, taper « admin » suffit), mot de passe « admin ».
// Créé une seule fois, avec 1 billet à venir et 2 billets de séances passées (pour essayer les avis).
async function creerCompteDeDemo() {
  const EMAIL = 'admin@cinnow.tn';
  const [existant] = await requete('select id from utilisateurs where email = $1', [EMAIL]);
  if (existant) return;

  const films = await requete(`select id from films where ${EN_SALLE} order by id limit 3`);
  const salle = await lireSalle();
  const empreinte = await bcrypt.hash('admin', 10);
  const billets = [
    // dans 3 jours, 2 places, avec des snacks
    {
      film: films[0],
      jours: 3,
      nbPlaces: 2,
      snacks: [
        { produitId: 2, quantite: 1 },
        { produitId: 5, quantite: 2 },
      ],
    },
    // il y a 2 et 5 jours (séances passées, à noter)
    { film: films[1], jours: -2, nbPlaces: 1, snacks: [] },
    { film: films[2], jours: -5, nbPlaces: 2, snacks: [{ produitId: 6, quantite: 1 }] },
  ];

  await transaction(async (client) => {
    const {
      rows: [compte],
    } = await client.query(
      `insert into utilisateurs (email, mot_de_passe, prenom, nom)
       values ($1, $2, 'Admin', 'Cinnow') returning id`,
      [EMAIL, empreinte],
    );
    for (const { film, jours, nbPlaces, snacks } of billets) {
      if (!film) continue;
      const {
        rows: [seance],
      } = await client.query(
        `select id from seances where film_id = $1 and date = aujourdhui() + $2::int
         order by heure desc limit 1`,
        [film.id, jours],
      );
      if (!seance) continue;
      const places = await placesLibres(client, seance.id, salle, nbPlaces);
      const lignes = (await lireArticles(snacks, ['snack', 'boisson'])).lignes ?? [];
      await enregistrerReservation(client, {
        seanceId: seance.id,
        places,
        lignes,
        total: places.length * salle.prixPlace + totalArticles(lignes),
        utilisateurId: compte.id,
      });
    }
  });
  console.log('Compte de démonstration créé : admin / admin.');
}

// Compte du personnel de démonstration, pour essayer le guichet : « guichet@cinnow.com » / « guichet ».
// (Les vrais comptes du personnel se créent avec npm run db:personnel, voir personnel.js.)
async function creerCompteGuichet() {
  const EMAIL = 'guichet@cinnow.com';
  const [existant] = await requete('select id from utilisateurs where email = $1', [EMAIL]);
  if (existant) return;
  await requete(
    `insert into utilisateurs (email, mot_de_passe, prenom, nom) values ($1, $2, 'Accueil', 'Cinnow')`,
    [EMAIL, await bcrypt.hash('guichet', 10)],
  );
  console.log('Compte du personnel de démonstration créé : guichet@cinnow.com / guichet.');
}

// Les premières places libres d'une séance, au milieu de la salle (rangées E, F… puis A à D)
async function placesLibres(client, seanceId, salle, nombre) {
  const { rows } = await client.query('select place from places_reservees where seance_id = $1', [
    seanceId,
  ]);
  const prises = new Set(rows.map((r) => r.place));
  const rangees = [...salle.rangees.slice(4), ...salle.rangees.slice(0, 4)];
  const milieu = Math.ceil(salle.placesParRangee / 2);
  const libres = [];
  for (const rangee of rangees) {
    for (let n = milieu; n <= salle.placesParRangee; n++) {
      if (!prises.has(`${rangee}${n}`)) libres.push(`${rangee}${n}`);
    }
  }
  return libres.slice(0, nombre);
}
