# CINNOW

Site de cinéma : découvrir les films à l'affiche, regarder leur bande-annonce, réserver sa place,
commander ses snacks à l'avance, puis noter le film et le service.

Projet Web — SUP'COM, Groupe 5 : Mouhamed Ali BEAOUI, Ghassen BENKAJI.

**Vidéo de démonstration :** [youtu.be/cXtkuDgoitg](https://youtu.be/cXtkuDgoitg) (5 min 38 : le site,
le serveur et la base de données en action).

**Sommaire :** [Lancer le projet](#lancer-le-projet) · [Choix du framework](#choix-du-framework) ·
[Fonctionnalités](#fonctionnalités) · [Backend](#backend-nodejs--express) ·
[Base de données](#base-de-données-postgresql) · [Tests](#tests) ·
[Accessibilité](#accessibilité) · [Performance](#performance-et-qualité-du-code) ·
[Organisation des dossiers](#organisation-des-dossiers)

## Lancer le projet

Il faut [Node.js](https://nodejs.org) (version 22 ou plus) et une base **PostgreSQL** (nous
utilisons [Neon](https://neon.tech), gratuite, rien à installer).

1. Copier `backend/.env.example` en `backend/.env` et y coller l'adresse de connexion de la base
   (`DATABASE_URL=postgresql://…`), et une clé secrète pour les connexions (`JWT_SECRET=…`, un long
   texte au hasard). Ce fichier contient des secrets : il n'est **jamais** envoyé sur GitHub
   (`.gitignore`).
2. Puis :

```bash
npm install            # installe les dépendances du site ET du serveur (une seule fois)
npm run db:installer   # crée les tables et y copie les films, produits… (une fois, puis après chaque modification de backend/donnees/)
npm run dev            # lance le serveur (port 3000) et le site (http://localhost:4200) ensemble
```

Au premier lancement, le serveur télécharge le modèle d'IA de la recherche intelligente (~120 Mo,
une seule fois, dans `backend/.modeles/`). Le site marche déjà pendant ce temps.

On peut aussi les lancer séparément, dans deux terminaux : `npm run api` puis `npm start`.
Pour créer la version de production : `npm run build` (le résultat va dans `dist/`).

**Pour tester sans vraies données :** tapez `admin` dans les champs de paiement. Dans « Mon compte »,
le **compte de démonstration** `admin` / `admin` (créé par `npm run db:installer`) a déjà un billet à
venir et deux séances passées à noter. Pour le **guichet** (personnel du cinéma) : `guichet@cinnow.com`
/ `guichet`.

## Choix du framework

**Angular (TypeScript)**. Il nous apporte :

- des **composants** réutilisables (carte film, en-tête, pied de page) ;
- le **routage** entre les pages, avec chargement de chaque page seulement quand on y va ;
- les **signals** pour gérer l'état (places choisies, compte connecté…) ;
- les **formulaires** (connexion, profil, avis).

Tout est en SCSS, avec la palette de la charte graphique (rapport Objectif 2).

**Node.js + Express** pour le serveur : le même langage (JavaScript) que le site.
**PostgreSQL** pour la base de données : les réservations, commandes et avis y sont enregistrés.

### Dépendances

| Outil | Version | Rôle |
|---|---|---|
| Angular (`@angular/*`) | 21 | Framework du site : composants, routage, formulaires, requêtes HTTP |
| TypeScript | 5.9 | Langage du site (JavaScript avec des types vérifiés) |
| RxJS | 7.8 | Utilisé par Angular pour les requêtes HTTP |
| Express | 5 | Serveur de l'API (`backend/`) |
| bcryptjs | 3 | Protège les mots de passe (seule leur empreinte est enregistrée) |
| jsonwebtoken | 9 | Jetons de connexion (JWT) |
| @huggingface/transformers | 4 | Fait tourner le petit modèle d'IA de la recherche intelligente dans le serveur |
| PostgreSQL (Neon) + `pg` | 18 / 8 | Base de données, et la librairie qui permet au serveur de lui parler |
| concurrently | 9 | Lance le site et le serveur avec une seule commande (`npm run dev`) |
| Vitest + jsdom | 4 / 28 | Tests du site |
| Prettier | 3 | Mise en forme automatique du code |
| ESLint + angular-eslint | 10 / 21 | Vérification du code TypeScript et des templates (dont les règles d'accessibilité) |

Aucune librairie de style ni d'animation : tout est écrit en SCSS et en TypeScript.

## Fonctionnalités

| Page | Adresse | Ce qu'on peut faire |
|---|---|---|
| Accueil | `/` | Films à la une en plein écran (parallaxe), films à l'affiche, prochaines sorties |
| Fiche film | `/film/:id` | Bande-annonce YouTube, séances des 7 prochains jours, synopsis, avis des spectateurs |
| Réservation | `/reservation/:seanceId` | Choix des places sur le plan de la salle, snacks en option, total en dinars |
| Paiement | `/paiement` | Carte bancaire, e-Dinar ou au comptoir ; vérification des champs ; récapitulatif. Pour une séance, le panier de la boutique est ajouté : un seul total |
| Confirmation | `/confirmation` | E-billet avec QR code (d'illustration), téléchargement en PDF, ajout au calendrier (.ics) |
| Boutique | `/boutique` | Snacks et boissons, puis les posters rangés comme sur une étagère (au survol, l'affiche s'ouvre) ; panier qui s'ouvre sur le côté sans changer de page (gardé dans le navigateur), commande à retirer au comptoir |
| Guichet (personnel) | `/guichet`, `/guichet/:seanceId`, `/guichet/historique` | Vente de places au comptoir : films du jour → séance → places et tarif de chaque place → encaissement → un billet imprimé par place ; historique des billets vendus, avec annulation ([détails](#guichet-personnel-du-cinéma)) |
| Mon compte | `/mon-compte` | Connexion / inscription, e-billets, **annulation d'une réservation** (jusqu'à 2 h avant), commandes, notation des films vus, **modification et suppression de ses avis**, profil |
| Actualités | `/actualites` | Article à la une, liste des articles, filtre par thème |
| Article | `/actualites/:id` | Texte complet, lien vers le film concerné, 3 autres articles à lire |
| À propos | `/a-propos` | Histoire du cinéma, salles et équipements, tarifs et abonnements, horaires |
| FAQ | `/faq` | Questions fréquentes rangées par thème, qui s'ouvrent au clic |
| Contact | `/contact` | Formulaire de contact (vérifié puis envoyé au serveur), coordonnées, plan d'accès |

Parcours complet : fiche film → séance → places et snacks → paiement → confirmation → « Mes billets ».

**Barre de recherche** (dans le menu, sur toutes les pages) : les films s'affichent pendant la frappe,
par titre, réalisateur, genre ou acteur, sans tenir compte des accents ; flèches ↑ ↓ et Entrée pour
ouvrir la fiche du film. On peut aussi **décrire le film** sans connaître son titre : la
[recherche intelligente](#recherche-intelligente-ia) propose alors les films qui correspondent
(« Suggestions de l'IA »).

**Paiement simulé :** aucun argent n'est débité et les données de carte ne sont ni envoyées ni
enregistrées. De même, le **QR code** des billets est un dessin d'illustration (toujours le même pour
un même billet) : il n'est pas lisible par un téléphone.

Le site s'adapte à l'ordinateur, à la tablette et au téléphone. Sur téléphone et tablette
(jusqu'à 1200 px), les liens du menu sont remplacés par un **bouton ☰** qui ouvre un panneau plein
écran (toutes les pages + recherche de films) ; il se ferme avec ✕, Échap ou en choisissant une page.

**États de chargement :** rien ne reste figé ou vide pendant que le site attend le serveur.

| Attente | Ce qui s'affiche |
|---|---|
| Démarrage du site (films et avis demandés au serveur) | Logo CINNOW traversé par un reflet doré |
| Passage d'une page à l'autre | Fine barre dorée en haut de l'écran (seulement si la page met plus de 0,12 s) |
| Liste des actualités | Squelettes : cartes grises à la forme des vrais articles |
| Plan de salle | « Vérification des places libres… » + spinner, plan estompé |
| Payer, envoyer un message, publier / modifier un avis, annuler | Spinner dans le bouton (et pas de double clic) |

Ces états sont annoncés aux lecteurs d'écran (`role="status"`, `aria-busy`).

**Deux langues, français et anglais :** le petit bouton rond « FR / EN » du menu change la langue de
tout le site (textes, dates, prix, titres et synopsis des films, produits). Les textes sont dans
`src/app/i18n/fr.ts` et `en.ts` ; dans le HTML, on écrit `{{ 'menu.films' | t }}`. Les traductions
des films et des produits sont envoyées par le serveur (champ `traductions` des fichiers JSON).

## Backend (Node.js + Express)

Le dossier `backend/` contient une petite **API REST**. Le site lui demande les films, les séances,
les produits, les avis et les actualités ; il lui envoie les réservations, les commandes et les avis,
et peut aussi **les modifier ou les supprimer** (affichage, création et mise à jour des données).

| Méthode | Adresse | Rôle |
|---|---|---|
| GET | `/api/films`, `/api/films/:id` | Films |
| GET | `/api/seances`, `/api/seances?filmId=3`, `/api/seances/:id` | Séances, avec les places occupées |
| GET | `/api/produits` | Snacks, boissons, posters |
| GET | `/api/salle` | Plan de la salle et prix d'une place |
| GET | `/api/avis`, `/api/avis?filmId=3` | Avis des spectateurs |
| GET | `/api/actualites`, `/api/actualites/:id` | Articles des Actualités |
| POST | `/api/reservations` | Réserver des places (refusé avec le code 409 si une place est déjà prise) |
| POST | `/api/commandes` | Commander à la boutique |
| POST | `/api/messages` | Envoyer un message depuis la page Contact (champs vérifiés) |
| POST | `/api/comptes/inscription` | Créer un compte → renvoie un jeton de connexion |
| POST | `/api/comptes/connexion` | Se connecter → renvoie un jeton de connexion |
| GET 🔒 | `/api/comptes/moi` | Son profil, ses billets et ses commandes |
| PUT 🔒 | `/api/comptes/moi` | Modifier son profil |
| DELETE 🔒 | `/api/reservations/:id` | Annuler SA réservation : ses places redeviennent libres (refusé moins de 2 h avant la séance) |
| POST 🔒 | `/api/avis` | Noter un film vu avec SON billet, une fois la séance passée (notes de 1 à 5) |
| PUT 🔒 | `/api/avis/:id` | Modifier SON avis |
| DELETE 🔒 | `/api/avis/:id` | Supprimer SON avis |
| GET | `/api/recherche?q=…` | Recherche intelligente : les films qui correspondent à une description |
| POST 👤 | `/api/guichet/ventes` | Vente au comptoir : places et tarif de chaque place (plein, étudiant, moins de 12 ans) |
| GET 👤 | `/api/guichet/billets?periode=` | Historique des billets (en ligne et au comptoir) : `a-venir`, `passees` ou `tout` |
| DELETE 👤 | `/api/guichet/billets/:reservationId/:place` | Annule un billet (une place) : la place redevient libre, le billet est gardé comme « annulé par le cinéma » ; refusé si la séance a commencé |

🔒 : il faut être connecté. 👤 : il faut être connecté avec un compte du personnel (`@cinnow.com`).
On peut réserver et commander sans compte, mais l'achat n'apparaît alors dans aucun « Mon compte ».

### Comptes (bcrypt + JWT)

- **bcrypt** : le mot de passe n'est **jamais** enregistré. bcrypt en calcule une « empreinte »
  (`motdepasse123` → `$2b$10$Xk9…`) impossible à retourner. À la connexion, il compare le mot de
  passe tapé avec l'empreinte. Même quelqu'un qui lirait la base ne verrait aucun mot de passe.
- **JWT** : à la connexion, le serveur donne au site un **jeton** signé avec une clé secrète
  (`JWT_SECRET`), valable 7 jours. Le site l'envoie avec chaque requête (en-tête
  `Authorization: Bearer …`, ajouté par `services/jeton.ts`). Le serveur vérifie la signature :
  un jeton modifié ou inventé est refusé (code 401), et le site déconnecte le visiteur.
- Le serveur vérifie que chaque billet, avis ou profil appartient bien au compte connecté : on ne
  peut ni annuler la réservation d'un autre, ni modifier son avis, ni noter un film sans billet.
- Les messages d'erreur ne disent pas si c'est l'e-mail ou le mot de passe qui est faux.

Le serveur **vérifie tout** ce que le site lui envoie et **calcule lui-même les prix** : on ne peut ni
réserver une place déjà vendue, ni changer un prix en modifiant la page.

### Guichet (personnel du cinéma)

Un spectateur arrive au cinéma sans réservation : l'employé de l'accueil lui vend ses places sur
une interface à part, sans bande-annonce, avis ni boutique.

1. Il se connecte dans « Mon compte » avec son compte du personnel : il arrive sur `/guichet`.
   Le menu et le pied de page du site sont remplacés par une barre noire (date et heure, employé
   connecté, déconnexion).
2. **Films du jour** : chaque film avec ses séances et le nombre de places libres (mis à jour
   chaque minute). Pastilles pour les jours suivants, filtre par titre.
3. **Un clic sur l'heure** ouvre le plan de la salle : le même que sur le site (composant
   `plan-salle`, partagé), sur le même fond noir.
4. Pour chaque place : **plein tarif** (12 DT), **étudiant** (9 DT) ou **moins de 12 ans** (8 DT,
   séances avant 20 h), sur justificatif. Les prix viennent de `backend/donnees/salle.json` (les
   mêmes que sur la page À propos).
5. **Encaisser** : le serveur vérifie et calcule le total, puis la page montre le montant à
   encaisser et **un billet par place** (QR code), imprimés avec la fenêtre d'impression
   (un billet par page, rien d'autre n'est imprimé).
6. **Historique** (lien dans la barre noire, `/guichet/historique`) : tous les billets vendus, en
   ligne ou au comptoir, avec le client, le vendeur et le n° de réservation. Recherche par nom du
   client, film ou n° de réservation, par salle et par place. Le bouton **Annuler** (avec
   confirmation) libère la place aussitôt et indique le montant à rembourser. Le billet n'est pas
   effacé : il reste dans la liste, « Annulé », et le spectateur le voit **« Annulé par le
   cinéma »** dans « Mon compte », avec le montant remboursé. Si toutes les places sont annulées,
   toute la réservation l'est (snacks compris) : plus de QR code, et plus d'avis possible avec ce
   billet. Un billet dont la séance a commencé ne peut plus être annulé.

Les places vendues au guichet sont enregistrées comme les réservations en ligne (avec le tarif de
chaque place et l'employé qui a vendu) : elles sont aussitôt prises sur le site, et **une place
ne peut pas être vendue deux fois**, ni en ligne ni au comptoir.

**Comptes du personnel** : un compte dont l'e-mail finit par **`@cinnow.com`**. Le serveur le
vérifie dans la base à chaque vente (le site ne peut pas se déclarer « personnel » tout seul).
Personne ne peut créer ou prendre une adresse `@cinnow.com` depuis le site (code 403) : c'est le
responsable du cinéma qui crée ces comptes, avec une commande :

```bash
npm run db:personnel -- sami@cinnow.com Sami "mot de passe"   # crée le compte (ou change son mot de passe)
```

### Recherche intelligente (IA)

On peut décrire un film avec ses propres mots, en français ou en anglais : « un prof seul dans
l'espace » → *Project Hail Mary*, « a jazz pianist falls in love » → *La La Land*, « le film avec
Zendaya » → ses 4 films. **Gratuit et sans clé** : un petit modèle d'IA open source
([multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small)) tourne directement
dans le serveur (`backend/recherche.js`), aucune donnée n'est envoyée à un service extérieur.

1. **Embeddings** : le modèle transforme un texte en une liste de 384 nombres qui résume son
   **sens**. Deux textes au sens proche donnent des listes proches, même sans mot en commun
   (« prof » ≈ « professeur », « espace » ≈ « vaisseau »).
2. **Au démarrage**, le serveur calcule la liste de chaque film à partir de son titre, son genre,
   son résumé (FR et EN), ses acteurs et ses mots-clés (colonnes `acteurs` et `mots_cles`).
3. **À chaque recherche**, il calcule la liste de la phrase tapée et la compare à celle de chaque
   film (similarité cosinus). Il garde les films qui se détachent nettement d'un film « moyen » :
   une phrase sans rapport (« recette de pizza ») ne propose aucun film.
4. Les noms propres (acteurs, réalisateur) sont aussi cherchés mot à mot : l'IA les comprend mal.

Le site n'interroge l'IA que si les titres ne suffisent pas (aucun titre trouvé, ou une description
de 3 mots ou plus), après une courte pause dans la frappe. Si l'IA ne répond pas, la recherche par
titre continue de marcher.

**Choix du modèle** : nous en avons comparé deux sur 9 descriptions de nos films ;
multilingual-e5-small trouve le bon film en premier 9 fois sur 9 (paraphrase-multilingual-MiniLM :
7 sur 9). Une recherche prend environ 5 ms. Le serveur utilise alors environ 550 Mo de mémoire
(dont ~200 Mo pour le dictionnaire de 250 000 morceaux de mots, qui couvre une centaine de langues).

### Base de données (PostgreSQL)

Toutes les données sont dans une base **PostgreSQL** hébergée chez Neon. Les tables sont décrites
dans `backend/schema.sql` :

| Table | Contenu |
|---|---|
| `films`, `produits`, `actualites`, `salle` | Le catalogue (copié depuis `backend/donnees/*.json` par `npm run db:installer`). Chaque film a aussi ses acteurs et des mots-clés, pour la recherche intelligente |
| `seances` | Le programme : 3 séances par jour et par film à l'affiche, dans l'une des 10 salles |
| `reservations`, `places_reservees`, `reservation_snacks` | Une réservation, ses places et ses snacks |
| `places_annulees` | Les billets annulés au guichet : la place est retirée de `places_reservees` (elle redevient libre) et gardée ici, avec son prix ; la réservation garde le montant remboursé |
| `commandes`, `commande_articles` | Les commandes de la boutique |
| `avis` | Les notes et commentaires des spectateurs |
| `messages` | Les messages de la page Contact |
| `utilisateurs` | Les comptes : e-mail (unique), empreinte bcrypt du mot de passe, profil. Les réservations, commandes et avis sont reliés au compte qui les a faits. Les comptes en `@cinnow.com` sont ceux du personnel ; une vente au guichet garde l'employé qui l'a faite (`vendeur_id`) et le tarif de chaque place |

Deux protections importantes :

- **Une place ne peut pas être vendue deux fois**, même si deux personnes cliquent à la même
  seconde : la table `places_reservees` a une clé unique (séance, place), la base refuse la
  deuxième et le site affiche « place déjà prise » (code 409).
- **Tout ou rien (transaction)** : une réservation, ses places et ses snacks sont enregistrés
  ensemble. Si une étape échoue, rien n'est enregistré.

Les requêtes sont écrites avec des paramètres (`where id = $1`) : une valeur envoyée par un visiteur
ne peut jamais être lue comme du code SQL (protection contre l'injection SQL).

Les films et produits se modifient dans `backend/donnees/*.json`, puis `npm run db:installer` les
recopie dans la base (sans effacer les réservations ni les comptes).

Seuls le panier de la boutique et le jeton de connexion restent gardés dans le navigateur
(`localStorage`).

## Tests

```bash
npm test              # tests du site (Angular + Vitest), relancés à chaque modification
npm run test:api      # tests du serveur (outil de test intégré à Node.js)
npm run test:tout     # les deux, une seule fois
npm run lint          # vérifie le code avec ESLint (erreurs, imports inutiles, accessibilité des templates)
npm run format:check  # vérifie la mise en forme avec Prettier
```

- **Site (88 tests)** : fonctions de mise en forme (dates, prix, durées, photos), traductions FR / EN,
  panier (et son tiroir, qui s'ouvre sans changer de page), QR code, barre de recherche (dont les
  suggestions de l'IA, avec un faux serveur), bouton de langue, menu du téléphone, barre de
  chargement, formulaire de contact, modification et suppression des avis, connexion (le mot de
  passe n'est jamais gardé dans le navigateur) et jeton ajouté aux requêtes ; guichet
  (films du jour, places libres, tarif de chaque place, pas de tarif −12 ans après 20 h, billets,
  place prise entre-temps, accès réservé au personnel, historique : recherche et annulation d'un billet).
  Les fichiers de test sont à côté du code qu'ils testent (`*.spec.ts`).
- **Serveur (43 tests)** : catalogue et actualités ; comptes (mot de passe enregistré seulement
  sous forme d'empreinte bcrypt, e-mail unique, mauvais mot de passe et jeton falsifié refusés) ;
  réservations (prix recalculé, **une place ne peut pas être vendue deux fois**, annulation
  seulement par son propriétaire, refusée moins de 2 h avant) ; avis (seulement pour un film vu
  avec son billet, modifiables seulement par leur auteur) ; messages de contact invalides refusés ;
  recherche intelligente avec le vrai modèle (description en français et en anglais, acteur,
  phrase sans rapport → aucun film) ; guichet (vente refusée sans compte du personnel, prix de
  chaque tarif calculés par le serveur, tarif −12 ans refusé après 20 h, adresses `@cinnow.com`
  impossibles à créer depuis le site, historique et annulation d'un billet réservés au personnel,
  remboursement d'une place, billet annulé gardé dans « Mon compte » comme « annulé par le cinéma »,
  pas d'avis avec un billet annulé, billet d'une séance passée impossible à annuler).
  Les tests utilisent une copie temporaire des tables (un schéma `test_…`, effacé à la fin) :
  ils ne touchent pas aux vraies réservations.

## Accessibilité

Audit fait avec **axe-core** (règles WCAG 2.1 niveaux A et AA) sur **23 écrans : aucune erreur**.
Les 15 pages, plus les états qui n'apparaissent qu'après une action : recherche intelligente
ouverte, places choisies, panier ouvert, réponse de la FAQ ouverte, formulaires de connexion et
d'inscription, chaque onglet de « Mon compte » (billets, commandes, avis, profil), vente au guichet
avec places et tarifs, et sur téléphone le menu ☰ ouvert. ESLint vérifie aussi les règles
d'accessibilité des templates à chaque `npm run lint`.

- Contrastes : textes d'aide en `--gris-doux` (5,4:1 sur blanc) ; bouton « Réserver » sur les photos
  de l'accueil avec un fond sombre flouté (au moins 8,6:1, mesuré sur les photos de tous les films).
- Balises sémantiques (`header`, `nav`, `main`, `section`, `article`…), textes pour lecteurs d'écran
  (`aria-label`, `visuellement-cache`), navigation au clavier (recherche, plan de salle, onglets).
- Les animations s'arrêtent si l'ordinateur est réglé sur « réduire les animations ».

## Performance et qualité du code

Scores **Lighthouse** de la version de production (`npm run build`), servie avec compression comme
chez un hébergeur :

| Page | Performance (ordinateur) | Performance (téléphone) | Accessibilité | Bonnes pratiques | SEO |
|---|---|---|---|---|---|
| Accueil | 96 | 80 | 100 | 100 | 100 |
| Fiche film | 94 | — | 100 | 100 | 100 |
| Actualités | 96 | 89 | 100 | 100 | 100 |
| Boutique | 100 | — | 100 | 100 | 100 |
| FAQ | 100 | 92 | 100 | 100 | 100 |
| Contact | 99 | — | 100 | 100 | 100 |

Le mode « téléphone » simule un téléphone moyen en 4G lente : l'accueil y est plus lent à cause de
sa grande photo plein écran.

Ce qui a été fait pour y arriver :

- **Images** en WebP (affiches converties depuis le JPEG, photos recompressées) : 3,9 Mo → 2,6 Mo.
  Chaque photo de film existe aussi en 800 px (`hero/800/`) : les cartes et les bandeaux la
  chargent à la place de la version 1920 px (`srcset`), 5 à 10 fois plus légère.
- **Chargement à la demande** : chaque page est un morceau de code séparé, téléchargé seulement
  quand on l'ouvre (`loadComponent`) ; les images hors de l'écran attendent d'être proches
  (`loading="lazy"`) ; la photo principale d'une page est chargée en priorité (`fetchpriority`).
- **Pas de décalage de mise en page** : toutes les images ont leurs dimensions, et la zone des pages
  fait au moins la hauteur de l'écran (sinon le pied de page sautait à l'arrivée de chaque page).
- **Code** : ESLint (`npm run lint`) ne signale plus aucune erreur ; Prettier est configuré
  (`npm run format:check`) ; code commenté en français.

## Organisation des dossiers

```
cinnow/
├── backend/               Serveur Node.js + Express (l'API)
│   ├── serveur.js         Point de départ : réglages et liste des routes
│   ├── routes/            Une route par sujet (catalogue, achats, avis, comptes, contact, recherche, guichet)
│   ├── auth.js            Jetons de connexion (JWT) et comptes du personnel (@cinnow.com)
│   ├── personnel.js       Crée un compte du personnel (npm run db:personnel)
│   ├── recherche.js       Recherche intelligente : le modèle d'IA et la comparaison des films
│   ├── seances.js         Calcul du programme et des places occupées
│   ├── db.js              Connexion à la base PostgreSQL
│   ├── schema.sql         Les tables de la base
│   ├── installer.js       Crée les tables et y copie les données de départ (npm run db:installer)
│   ├── .env.example       Modèle du fichier .env (adresse de la base ; le vrai .env n'est pas sur GitHub)
│   ├── tests/             Tests de l'API
│   └── donnees/           Données de départ (films, produits, avis, actualités, salle)
├── public/images/         Images du site
│   ├── affiches/          Affiches verticales des films
│   ├── hero/              Grandes photos horizontales (1920 px)
│   │   └── 800/           Les mêmes en 800 px, pour les cartes et les bandeaux
│   └── produits/          Snacks, boissons et posters de la boutique
├── src/
│   ├── index.html         Page HTML de départ (polices, titre)
│   ├── styles.scss        Styles communs : palette, textes, boutons
│   └── app/
│       ├── app.routes.ts  Liste des pages et de leurs adresses
│       ├── app.config.ts  Réglages d'Angular (routeur…)
│       ├── pages/         Une page = un dossier (15 pages : accueil, fiche-film, reservation, contact, guichet…)
│       ├── components/    Morceaux réutilisés sur plusieurs pages (header, footer, carte-film,
│       │                  carte-actualite, qr-code, fond-films, barre-navigation, plan-salle,
│       │                  entete-guichet, tiroir-panier, etagere-posters)
│       ├── directives/    Comportements ajoutés aux balises (apparition au défilement)
│       ├── services/      Appels à l'API (api, catalogue) et état partagé (compte, panier, avis…),
│       │                  détaillés dans services/README.md
│       ├── models/        Forme des données (Film, Seance, Avis, Reservation…)
│       ├── i18n/          Traductions : fr.ts, en.ts, langue choisie et filtre « | t »
│       ├── styles/        Styles partagés : pages sombres de la Réservation et de la vente au guichet
│       └── utils/         Petites fonctions (formats de date, prix, durée ; tailles des photos ;
│                          stockage ; mode test)
├── proxy.conf.json        En développement, envoie les requêtes /api vers le serveur (port 3000)
├── eslint.config.js, .prettierrc   Règles d'ESLint et de Prettier
├── angular.json, tsconfig*.json, package.json   Configuration (ne pas supprimer)
└── node_modules/          Dépendances installées par npm install (non envoyé sur GitHub)
```

Chaque page ou composant a en général 3 fichiers : `.ts` (logique), `.html` (structure), `.scss`
(style), plus un `.spec.ts` (ses tests) quand il en a. `qr-code` n'a qu'un `.ts` : son HTML
est écrit directement dedans (`template`).

**Conventions :** noms de fichiers en minuscules avec des tirets (`fiche-film`, `the-odyssey.webp`) ;
code, commentaires et noms de variables en français.
