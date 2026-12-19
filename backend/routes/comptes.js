// Comptes des spectateurs : inscription, connexion, « Mon compte » et profil.
//
// Le mot de passe n'est JAMAIS enregistré tel quel : bcrypt le transforme en une « empreinte »
// impossible à retourner (« motdepasse123 » → « $2b$10$Xk9… »). À la connexion, bcrypt compare le
// mot de passe tapé avec l'empreinte. Même quelqu'un qui lirait la base ne verrait aucun mot de passe.

import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { DOMAINE_PERSONNEL, creerJeton, estPersonnel, exigerConnexion } from '../auth.js';
import { requete } from '../db.js';

const routeur = Router();

const DEJA_EXISTANT = '23505'; // code PostgreSQL : valeur unique déjà présente (e-mail déjà utilisé)
const COUT_BCRYPT = 10; // 2^10 tours de calcul : lent exprès, pour décourager qui essaierait des millions de mots de passe
const VERSIONS = ['VF', 'VO', 'peu-importe'];

// Une ligne de la table « utilisateurs » → l'objet Utilisateur du site (sans le mot de passe !).
// « personnel » : compte du personnel du cinéma (e-mail en @cinnow.com), qui ouvre le guichet.
const COLONNES_UTILISATEUR = `prenom, nom, email, telephone,
  version_preferee as "versionPreferee", newsletter,
  email like '%${DOMAINE_PERSONNEL}' as personnel`;

const normaliserEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : '');
const estEmail = (email) => /^\S+@\S+\.\S+$/.test(email) && email.length <= 254;
const texte = (valeur) => (typeof valeur === 'string' ? valeur.trim() : '');

// Vérifie le prénom, le nom et l'e-mail (inscription et profil). Renvoie un message d'erreur ou null.
function erreurIdentite({ prenom, nom, email }) {
  if (!prenom || prenom.length > 60) return 'Le prénom est obligatoire (60 caractères maximum).';
  if (nom.length > 60) return 'Le nom fait 60 caractères maximum.';
  if (!estEmail(email)) return 'Adresse e-mail invalide.';
  return null;
}

const EMAIL_PRIS = { message: 'Un compte existe déjà avec cette adresse e-mail.' };
// Personne ne peut se donner un compte du personnel depuis le site
const EMAIL_RESERVE = {
  message: `Les adresses ${DOMAINE_PERSONNEL} sont réservées au personnel du cinéma.`,
};

// POST /api/comptes/inscription  { prenom, nom, email, motDePasse } → { jeton, utilisateur }
routeur.post('/inscription', async (req, res) => {
  const prenom = texte(req.body?.prenom);
  const nom = texte(req.body?.nom);
  const email = normaliserEmail(req.body?.email);
  const { motDePasse } = req.body ?? {};

  const erreur = erreurIdentite({ prenom, nom, email });
  if (erreur) return res.status(400).json({ message: erreur });
  if (estPersonnel(email)) return res.status(403).json(EMAIL_RESERVE);
  // bcrypt ne prend en compte que les 72 premiers octets : on refuse au-delà
  if (
    typeof motDePasse !== 'string' ||
    motDePasse.length < 6 ||
    Buffer.byteLength(motDePasse) > 72
  ) {
    return res
      .status(400)
      .json({ message: 'Le mot de passe doit faire entre 6 et 72 caractères.' });
  }

  const empreinte = await bcrypt.hash(motDePasse, COUT_BCRYPT);
  try {
    const [compte] = await requete(
      `insert into utilisateurs (email, mot_de_passe, prenom, nom) values ($1, $2, $3, $4)
       returning id, ${COLONNES_UTILISATEUR}`,
      [email, empreinte, prenom, nom],
    );
    const { id, ...utilisateur } = compte;
    res.status(201).json({ jeton: creerJeton(id), utilisateur });
  } catch (erreurBase) {
    if (erreurBase.code === DEJA_EXISTANT) return res.status(409).json(EMAIL_PRIS);
    throw erreurBase;
  }
});

// Empreinte d'un mot de passe quelconque : si l'e-mail est inconnu, on fait quand même une
// comparaison, pour que la réponse prenne le même temps (sinon on devinerait quels e-mails existent)
const EMPREINTE_FACTICE = bcrypt.hashSync('compte-inexistant', COUT_BCRYPT);

// POST /api/comptes/connexion  { email, motDePasse } → { jeton, utilisateur }
routeur.post('/connexion', async (req, res) => {
  const email = normaliserEmail(req.body?.email);
  const motDePasse = typeof req.body?.motDePasse === 'string' ? req.body.motDePasse : '';

  const [compte] = await requete(
    `select id, mot_de_passe, ${COLONNES_UTILISATEUR} from utilisateurs where email = $1`,
    [email],
  );
  const correct = await bcrypt.compare(motDePasse, compte?.mot_de_passe ?? EMPREINTE_FACTICE);
  // Même message dans les deux cas : on ne dit pas si c'est l'e-mail ou le mot de passe qui est faux
  if (!compte || !correct) {
    return res.status(401).json({ message: 'E-mail ou mot de passe incorrect.' });
  }
  const { id, mot_de_passe: _empreinte, ...utilisateur } = compte;
  res.json({ jeton: creerJeton(id), utilisateur });
});

// ---------- Routes réservées au compte connecté ----------

// Un produit acheté, au prix payé ce jour-là (l.prix_unitaire), au format Produit du site
const PRODUIT_PAYE = `json_build_object('id', pr.id, 'nom', pr.nom, 'description', pr.description,
  'prix', l.prix_unitaire, 'categorie', pr.categorie, 'image', pr.image,
  'traductions', pr.traductions)`;

// GET /api/comptes/moi → { utilisateur, billets, commandes }
routeur.get('/moi', exigerConnexion, async (req, res) => {
  const [utilisateur] = await requete(
    `select ${COLONNES_UTILISATEUR} from utilisateurs where id = $1`,
    [req.utilisateurId],
  );
  // Compte supprimé depuis la connexion : le jeton ne vaut plus rien
  if (!utilisateur)
    return res.status(401).json({ message: 'Compte introuvable : reconnectez-vous.' });

  // Chaque billet avec ses places et ses snacks (au prix payé), du plus récent au plus ancien.
  // Les places annulées par le cinéma (guichet) restent visibles, avec le montant remboursé.
  const billets = await requete(
    `select r.id, r.seance_id as "seanceId", r.total, r.rembourse,
       r.annulee_le is not null as annulee,
       (select coalesce(array_agg(p.place order by p.place), '{}') from places_reservees p
        where p.reservation_id = r.id) as places,
       (select coalesce(array_agg(a.place order by a.place), '{}') from places_annulees a
        where a.reservation_id = r.id) as "placesAnnulees",
       (select coalesce(json_agg(json_build_object('produit', ${PRODUIT_PAYE}, 'quantite', l.quantite)
                                 order by pr.id), '[]')
        from reservation_snacks l join produits pr on pr.id = l.produit_id
        where l.reservation_id = r.id) as snacks
     from reservations r where r.utilisateur_id = $1 order by r.cree_le desc`,
    [req.utilisateurId],
  );
  const commandes = await requete(
    `select c.id, c.total, c.date,
       (select coalesce(json_agg(json_build_object('produit', ${PRODUIT_PAYE}, 'quantite', l.quantite)
                                 order by pr.id), '[]')
        from commande_articles l join produits pr on pr.id = l.produit_id
        where l.commande_id = c.id) as articles
     from commandes c where c.utilisateur_id = $1 order by c.id desc`,
    [req.utilisateurId],
  );
  res.json({ utilisateur, billets, commandes });
});

// PUT /api/comptes/moi  { prenom, nom, email, telephone, versionPreferee, newsletter }
routeur.put('/moi', exigerConnexion, async (req, res) => {
  const prenom = texte(req.body?.prenom);
  const nom = texte(req.body?.nom);
  const email = normaliserEmail(req.body?.email);
  const telephone = texte(req.body?.telephone);
  const { versionPreferee, newsletter } = req.body ?? {};

  const erreur = erreurIdentite({ prenom, nom, email });
  if (erreur) return res.status(400).json({ message: erreur });
  if (telephone.length > 30)
    return res.status(400).json({ message: 'Numéro de téléphone trop long.' });
  if (!VERSIONS.includes(versionPreferee) || typeof newsletter !== 'boolean') {
    return res.status(400).json({ message: 'Préférences invalides.' });
  }
  // Un spectateur ne peut pas prendre une adresse du personnel (un membre du personnel garde la sienne)
  if (estPersonnel(email)) {
    const [actuel] = await requete('select email from utilisateurs where id = $1', [
      req.utilisateurId,
    ]);
    if (actuel?.email !== email) return res.status(403).json(EMAIL_RESERVE);
  }

  try {
    const [utilisateur] = await requete(
      `update utilisateurs set prenom = $2, nom = $3, email = $4, telephone = $5,
         version_preferee = $6, newsletter = $7
       where id = $1 returning ${COLONNES_UTILISATEUR}`,
      [req.utilisateurId, prenom, nom, email, telephone, versionPreferee, newsletter],
    );
    if (!utilisateur)
      return res.status(401).json({ message: 'Compte introuvable : reconnectez-vous.' });
    res.json(utilisateur);
  } catch (erreurBase) {
    if (erreurBase.code === DEJA_EXISTANT) return res.status(409).json(EMAIL_PRIS);
    throw erreurBase;
  }
});

export default routeur;
