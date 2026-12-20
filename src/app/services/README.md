# services/

Les services parlent au serveur (l'API dans `backend/`) et gardent les données partagées entre
les pages. Un seul exemplaire de chaque service existe dans tout le site (`providedIn: 'root'`).

| Fichier | Rôle |
|---|---|
| `api.ts` | Toutes les requêtes HTTP vers l'API (`/api/...`) |
| `catalogue.ts` | Films, séances, produits et plan de salle, chargés au démarrage du site |
| `actualites.ts` | Articles de la page Actualités, chargés la première fois qu'on ouvre la page |
| `avis.ts` | Avis des spectateurs : lecture, publication, modification et suppression |
| `compte.ts` | Compte du spectateur : connexion, inscription, profil, billets et commandes |
| `session.ts` | Jeton de connexion (JWT) et profil gardés dans le navigateur |
| `jeton.ts` | Ajoute le jeton à chaque requête ; déconnecte si le serveur répond 401 |
| `acces-personnel.ts` | Garde les pages du guichet pour les comptes du personnel (`@cinnow.com`) |
| `panier.ts` | Panier de la boutique, gardé dans le navigateur, ajouté au total d'une réservation |
| `reservation-en-cours.ts` | Places et snacks choisis, gardés entre les pages Réservation et Paiement |
| `dernier-achat.ts` | Dernier achat payé, affiché par la page Confirmation |

Les fichiers `*.spec.ts` sont les tests de ces services.
