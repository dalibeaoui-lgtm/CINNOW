// Serveur de l'API CINNOW (Node.js + Express), relié à la base PostgreSQL (Neon).
// Lancement : npm start (dans ce dossier), puis http://localhost:3000/api/films
// Première fois : npm run db:installer (crée les tables et y copie les films, produits…)

import express from 'express';
import { lireJeton } from './auth.js';
import { requete } from './db.js';
import { preparerRecherche } from './recherche.js';
import routesAchats from './routes/achats.js';
import routesAvis from './routes/avis.js';
import routesCatalogue from './routes/catalogue.js';
import routesComptes from './routes/comptes.js';
import routesContact from './routes/contact.js';
import routesGuichet from './routes/guichet.js';
import routesRecherche from './routes/recherche.js';

const PORT = process.env.PORT ?? 3000;
const app = express();

// Lit le corps des requêtes envoyées en JSON (POST)
app.use(express.json({ limit: '20kb' }));

// Affiche chaque requête dans le terminal : « POST /api/reservations → 201 (12 ms) »
app.use((req, res, next) => {
  const debut = Date.now();
  res.on('finish', () =>
    console.log(`${req.method} ${req.originalUrl} → ${res.statusCode} (${Date.now() - debut} ms)`),
  );
  next();
});

// Qui fait la requête ? Lit le jeton de connexion (JWT) s'il y en a un → req.utilisateurId
app.use(lireJeton);

// Pour vérifier que le serveur tourne et qu'il joint la base de données
app.get('/api/sante', async (req, res) => {
  await requete('select 1');
  res.json({ ok: true, base: 'connectée' });
});

app.use('/api', routesCatalogue); // /api/films, /api/seances, /api/produits, /api/salle
app.use('/api', routesAchats); //    /api/reservations, /api/commandes
app.use('/api/avis', routesAvis); // /api/avis
app.use('/api/comptes', routesComptes); // /api/comptes/inscription, /connexion, /moi
app.use('/api/messages', routesContact); // /api/messages (formulaire de contact)
app.use('/api/recherche', routesRecherche); // /api/recherche?q=… (recherche intelligente)
app.use('/api/guichet', routesGuichet); // /api/guichet/ventes, /billets (personnel du cinéma)

// Adresse inconnue
app.use((req, res) => res.status(404).json({ message: `Aucune route ${req.method} ${req.path}.` }));

// Erreur imprévue (ou JSON mal formé) : on répond proprement au lieu de planter
app.use((erreur, req, res, next) => {
  if (erreur.type === 'entity.parse.failed')
    return res.status(400).json({ message: 'JSON invalide.' });
  console.error(erreur);
  res.status(500).json({ message: 'Erreur interne du serveur.' });
});

// On vérifie la base avant d'accepter des visiteurs : un message clair plutôt qu'une erreur plus tard
try {
  const [{ films }] = await requete('select count(*)::int as films from films');
  app.listen(PORT, () => {
    console.log(`API CINNOW prête sur http://localhost:${PORT}/api (base : ${films} films)`);
  });
  // Prépare l'IA en arrière-plan : le site répond déjà pendant ce temps
  preparerRecherche()
    .then(() => console.log('Recherche intelligente prête.'))
    .catch((erreur) => console.warn('Recherche intelligente indisponible :', erreur.message));
} catch (erreur) {
  console.error('Impossible de joindre la base de données :', erreur.message);
  console.error('Vérifiez backend/.env (DATABASE_URL), puis lancez « npm run db:installer ».');
  process.exit(1);
}
