// Connexion des spectateurs avec un JWT (« JSON Web Token »).
//
// À la connexion, le serveur donne au navigateur un JETON : un petit texte signé avec une clé secrète
// (JWT_SECRET, dans backend/.env), qui dit « ce visiteur est le compte n° 1042, jusqu'au … ».
// Le site renvoie ce jeton avec chaque requête (en-tête « Authorization: Bearer … »).
// Le serveur vérifie la signature : un jeton modifié ou inventé est refusé, car il faudrait
// connaître la clé secrète pour le signer.

import jwt from 'jsonwebtoken';
import { requete } from './db.js';

const SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  throw new Error(
    'JWT_SECRET manquante : ajoutez dans backend/.env une ligne JWT_SECRET=… (un long texte aléatoire).',
  );
}

const DUREE = '7d'; // il faut se reconnecter après 7 jours

export function creerJeton(utilisateurId) {
  return jwt.sign({ sub: String(utilisateurId) }, SECRET, {
    algorithm: 'HS256',
    expiresIn: DUREE,
  });
}

// Lit le jeton de chaque requête, s'il y en a un :
//   req.utilisateurId = numéro du compte connecté, ou null pour un visiteur sans compte.
//   req.jetonInvalide = true si le jeton est faux ou expiré.
// Les pages publiques (films, séances…) marchent dans tous les cas.
export function lireJeton(req, res, next) {
  req.utilisateurId = null;
  req.jetonInvalide = false;
  const [type, jeton] = (req.get('authorization') ?? '').split(' ');
  if (type === 'Bearer' && jeton) {
    try {
      const contenu = jwt.verify(jeton, SECRET, { algorithms: ['HS256'] });
      req.utilisateurId = Number(contenu.sub);
    } catch {
      req.jetonInvalide = true;
    }
  }
  next();
}

const SESSION_EXPIREE = { message: 'Votre session a expiré : reconnectez-vous.' };

// Pour les routes réservées aux comptes (« Mon compte », annuler, noter…)
export function exigerConnexion(req, res, next) {
  if (req.jetonInvalide) return res.status(401).json(SESSION_EXPIREE);
  if (!req.utilisateurId)
    return res.status(401).json({ message: 'Connectez-vous pour continuer.' });
  next();
}

// Pour les achats, ouverts à tous : un visiteur sans compte peut acheter, mais un jeton expiré
// est signalé (sinon le billet serait enregistré sans compte et n'apparaîtrait pas dans « Mes billets »)
export function refuserJetonInvalide(req, res, next) {
  if (req.jetonInvalide) return res.status(401).json(SESSION_EXPIREE);
  next();
}

// ---------- Personnel du cinéma ----------
// Un compte du personnel est un compte dont l'e-mail finit par @cinnow.com. Ces comptes ne
// peuvent pas être créés depuis le site (voir routes/comptes.js) : seulement avec
// « npm run db:personnel » (backend/personnel.js), par le responsable du cinéma.
export const DOMAINE_PERSONNEL = '@cinnow.com';
export const estPersonnel = (email) =>
  typeof email === 'string' && email.toLowerCase().endsWith(DOMAINE_PERSONNEL);

// Pour les routes du guichet. On relit l'e-mail dans la base à chaque fois : le jeton dit seulement
// QUI est connecté, et le site ne peut pas se déclarer « personnel » tout seul.
export async function exigerPersonnel(req, res, next) {
  if (req.jetonInvalide) return res.status(401).json(SESSION_EXPIREE);
  if (!req.utilisateurId)
    return res.status(401).json({ message: 'Connectez-vous avec votre compte du personnel.' });
  const [compte] = await requete('select email from utilisateurs where id = $1', [
    req.utilisateurId,
  ]);
  if (!estPersonnel(compte?.email)) {
    return res.status(403).json({ message: 'Réservé au personnel du cinéma.' });
  }
  next();
}
