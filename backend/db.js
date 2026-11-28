// Connexion à la base PostgreSQL (hébergée chez Neon).
//
// L'adresse de connexion est dans backend/.env (DATABASE_URL), jamais dans le code ni sur GitHub :
// elle contient le mot de passe de la base.

import pg from 'pg';

// Le cinéma est à Tunis : les dates et heures des séances sont celles de Tunis, même si le serveur
// tourne ailleurs (Render est réglé sur l'heure UTC). À faire avant tout calcul de date.
process.env.TZ = 'Africa/Tunis';

// Les valeurs renvoyées par PostgreSQL arrivent en texte pour certains types : on les convertit
pg.types.setTypeParser(20, Number); //       bigint  (numéros de réservation, de séance…) → nombre
pg.types.setTypeParser(1700, Number); //     numeric (prix, notes) → nombre
pg.types.setTypeParser(1082, (texte) => texte); // date → « 2026-11-29 », sans fuseau horaire

if (!process.env.DATABASE_URL) {
  throw new Error(
    'DATABASE_URL manquante : copiez backend/.env.example en backend/.env et collez-y l’adresse de la base Neon.',
  );
}

// Schéma de travail : « public » normalement. Les tests utilisent un schéma à eux (CINNOW_SCHEMA),
// créé puis supprimé, pour ne jamais toucher aux vraies données.
export const SCHEMA = process.env.CINNOW_SCHEMA;

function adresseDeConnexion() {
  const url = new URL(process.env.DATABASE_URL);
  // Chiffrement de la connexion avec vérification du certificat (recommandé par la librairie pg)
  url.searchParams.set('sslmode', 'verify-full');
  // Les tests ont besoin d'une vraie session (pour « search_path ») : on prend l'accès direct
  // de Neon plutôt que l'accès partagé (« -pooler »), qui convient au site lui-même
  if (SCHEMA) url.hostname = url.hostname.replace('-pooler', '');
  return url.toString();
}

export const pool = new pg.Pool({ connectionString: adresseDeConnexion(), max: 5 });

if (SCHEMA) {
  if (!/^[a-z0-9_]+$/.test(SCHEMA)) throw new Error('Nom de schéma invalide : ' + SCHEMA);
  pool.on('connect', (client) => client.query(`set search_path to ${SCHEMA}`));
}

// Une requête : renvoie la liste des lignes. Les valeurs passent par $1, $2… (jamais collées dans
// le texte) : c'est ce qui protège des injections SQL.
export async function requete(texte, valeurs = []) {
  return (await pool.query(texte, valeurs)).rows;
}

// Plusieurs requêtes « tout ou rien » : si l'une échoue, aucune n'est enregistrée.
// Exemple : une réservation = la réservation + ses places + ses snacks.
export async function transaction(travail) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const resultat = await travail(client);
    await client.query('commit');
    return resultat;
  } catch (erreur) {
    await client.query('rollback');
    throw erreur;
  } finally {
    client.release();
  }
}

// Retire les champs vides (null) d'une ligne, pour renvoyer au site exactement le même format
// qu'avant (ex. un film sans photo n'a pas de champ « photo »)
export function sansVides(objet) {
  return Object.fromEntries(Object.entries(objet).filter(([, valeur]) => valeur !== null));
}
