// Programme des séances.
//
// Chaque film à l'affiche passe 3 fois par jour, des 30 derniers jours aux 7 prochains, toujours dans
// la même salle. Le cinéma a NB_SALLES salles : les films se les partagent (1er film → salle 1,
// 2e → salle 2…, 11e → de nouveau salle 1). Le programme est enregistré dans la table « seances »
// (une fois par jour, au premier appel) ; les places occupées viennent de la table « places_reservees ».

import { requete } from './db.js';

// Nombre de salles du cinéma (affiché sur la page À propos)
export const NB_SALLES = 10;

// Films en salle : « à l'affiche », ou « prochainement » dont la date de sortie est arrivée.
// Un film à venir passe donc tout seul à l'affiche le jour de sa sortie (avec ses séances),
// sans modifier films.json. À utiliser dans une requête sur la table « films ».
export const EN_SALLE = `(statut = 'a-l-affiche' or (statut = 'prochainement' and date_sortie <= current_date))`;

const PROGRAMMES = [
  [
    { heure: '14:00', version: 'VF' },
    { heure: '17:30', version: 'VO' },
    { heure: '21:00', version: 'VO' },
  ],
  [
    { heure: '13:30', version: 'VF' },
    { heure: '16:45', version: 'VF' },
    { heure: '20:15', version: 'VO' },
  ],
  [
    { heure: '15:00', version: 'VO' },
    { heure: '18:30', version: 'VF' },
    { heure: '22:00', version: 'VO' },
  ],
];

const deuxChiffres = (n) => String(n).padStart(2, '0');

// Date → « 2026-11-13 » (heure locale du serveur)
export function versAAAAMMJJ(date) {
  return `${date.getFullYear()}-${deuxChiffres(date.getMonth() + 1)}-${deuxChiffres(date.getDate())}`;
}

// Vrai si la séance a déjà commencé
export function estPassee(seance) {
  const maintenant = new Date();
  return (
    `${seance.date} ${seance.heure}` <=
    `${versAAAAMMJJ(maintenant)} ${maintenant.toTimeString().slice(0, 5)}`
  );
}

// Numéro de séance stable d'un jour à l'autre : film 1, le 13/11/2026 à 14:00 → 1202611131400
function numeroSeance(filmId, date, heure) {
  return Number(`${filmId}${date.replaceAll('-', '')}${heure.replace(':', '')}`);
}

// L'inverse : 1202611131400 → { filmId: 1, date: '2026-11-13', heure: '14:00', version: 'VF' }
// (les 12 derniers chiffres sont la date et l'heure, le début est le numéro du film)
export function seanceDepuisNumero(id) {
  const texte = String(id);
  const [d, h] = [texte.slice(-12, -4), texte.slice(-4)];
  const heure = `${h.slice(0, 2)}:${h.slice(2)}`;
  const version = PROGRAMMES.flat().find((p) => p.heure === heure)?.version;
  if (!version) return null;
  return {
    filmId: Number(texte.slice(0, -12)),
    date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`,
    heure,
    version,
  };
}

// Numéro du jour depuis le 1er janvier 1970 : sert à choisir les horaires d'un film pour une date.
// Il dépend de la date elle-même (et pas d'aujourd'hui) : les horaires d'un jour ne changent jamais.
function numeroDuJour(aaaammjj) {
  const [annee, mois, jour] = aaaammjj.split('-').map(Number);
  return Math.round(Date.UTC(annee, mois - 1, jour) / 86_400_000);
}

// Ajoute à la table « seances » les séances qui manquent pour les 30 derniers et 7 prochains jours.
// Une seule fois par jour : les appels suivants ne font rien.
let dernierJourPrepare = null;

export async function preparerProgramme() {
  const aujourdhui = versAAAAMMJJ(new Date());
  if (dernierJourPrepare === aujourdhui) return;

  const films = await requete(`select id from films where ${EN_SALLE} order by id`);
  const lignes = { id: [], film: [], date: [], heure: [], version: [], salle: [] };
  films.forEach((film, rang) => {
    const salle = (rang % NB_SALLES) + 1;
    for (let jour = -30; jour < 7; jour++) {
      const date = new Date();
      date.setDate(date.getDate() + jour);
      const aaaammjj = versAAAAMMJJ(date);
      const programme = PROGRAMMES[(film.id + numeroDuJour(aaaammjj)) % PROGRAMMES.length];
      for (const { heure, version } of programme) {
        lignes.id.push(numeroSeance(film.id, aaaammjj, heure));
        lignes.film.push(film.id);
        lignes.date.push(aaaammjj);
        lignes.heure.push(heure);
        lignes.version.push(version);
        lignes.salle.push(salle);
      }
    }
  });

  // Toutes les séances en une seule requête ; celles qui existent déjà gardent leurs réservations
  await requete(
    `insert into seances (id, film_id, date, heure, version, salle)
     select * from unnest($1::bigint[], $2::int[], $3::date[], $4::text[], $5::text[], $6::int[])
     on conflict (id) do update set salle = excluded.salle`,
    [lignes.id, lignes.film, lignes.date, lignes.heure, lignes.version, lignes.salle],
  );
  dernierJourPrepare = aujourdhui;
}

// Séances (toutes, ou celles d'un film, ou une seule), chacune avec la liste de ses places occupées.
// Même format qu'avant pour le site : { id, filmId, date, heure, version, salle, placesOccupees }
async function lireSeances({ filmId = null, id = null } = {}) {
  await preparerProgramme();
  return requete(
    `select s.id, s.film_id as "filmId", s.date, s.heure, s.version, s.salle,
            coalesce(array_agg(p.place order by p.place) filter (where p.place is not null), '{}')
              as "placesOccupees"
     from seances s
     left join places_reservees p on p.seance_id = s.id
     where ($1::int is null or s.film_id = $1) and ($2::bigint is null or s.id = $2)
     group by s.id
     order by s.date, s.heure, s.film_id`,
    [filmId, id],
  );
}

// Seulement les films encore à l'affiche (un film passé en « prochainement » garde ses anciennes
// séances dans la table pour l'historique des réservations, mais on ne les montre plus)
export async function toutesLesSeances(filmId = null) {
  const seances = await lireSeances({ filmId });
  const aLAffiche = new Set(
    (await requete(`select id from films where ${EN_SALLE}`)).map((f) => f.id),
  );
  return seances.filter((s) => aLAffiche.has(s.filmId));
}

export async function trouverSeance(id) {
  if (!Number.isSafeInteger(id)) return undefined;
  return (await lireSeances({ id }))[0];
}
