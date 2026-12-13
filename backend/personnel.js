// Crée un compte du personnel (pour le guichet), ou change son mot de passe s'il existe déjà.
// Le site ne permet pas de créer ces comptes : c'est le responsable du cinéma qui lance
// cette commande, dans le dossier backend.
//
//   npm run db:personnel -- sami.trabelsi@cinnow.com Sami "un mot de passe"
//
// L'adresse doit finir par @cinnow.com. Le mot de passe est enregistré avec bcrypt, comme pour
// les spectateurs (jamais en clair).

import bcrypt from 'bcryptjs';
import { DOMAINE_PERSONNEL, estPersonnel } from './auth.js';
import { pool, requete } from './db.js';

const [emailTape, prenom, motDePasse, nom = ''] = process.argv.slice(2);
const email = (emailTape ?? '').trim().toLowerCase();

try {
  if (!estPersonnel(email) || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error(`L’adresse doit finir par ${DOMAINE_PERSONNEL} (ex. sami@cinnow.com).`);
  }
  if (!prenom?.trim() || prenom.trim().length > 60) {
    throw new Error('Indiquez le prénom (60 caractères maximum).');
  }
  if (
    typeof motDePasse !== 'string' ||
    motDePasse.length < 6 ||
    Buffer.byteLength(motDePasse) > 72
  ) {
    throw new Error('Le mot de passe doit faire entre 6 et 72 caractères.');
  }

  const empreinte = await bcrypt.hash(motDePasse, 10);
  const [compte] = await requete(
    `insert into utilisateurs (email, mot_de_passe, prenom, nom) values ($1, $2, $3, $4)
     on conflict (email) do update set mot_de_passe = excluded.mot_de_passe,
       prenom = excluded.prenom, nom = excluded.nom
     returning (xmax = 0) as nouveau`,
    [email, empreinte, prenom.trim(), nom.trim()],
  );
  console.log(
    compte.nouveau
      ? `Compte du personnel créé : ${email}. Il peut se connecter dans « Mon compte ».`
      : `Compte ${email} mis à jour (nouveau mot de passe).`,
  );
} catch (erreur) {
  console.error('Échec :', erreur.message);
  console.error('Usage : npm run db:personnel -- prenom@cinnow.com Prénom "mot de passe" [Nom]');
  process.exitCode = 1;
} finally {
  await pool.end();
}
