# Contribuer à CINNOW

Ce document explique comment nous travaillons sur CINNOW : préparer le projet, faire une
modification, la vérifier et l'ajouter à la branche `main`.

## Préparer le projet

Il faut [Node.js](https://nodejs.org) (version 22 ou plus) et une base PostgreSQL (nous utilisons
[Neon](https://neon.tech)).

```bash
git clone https://github.com/dalibeaoui-lgtm/CINNOW.git
cd CINNOW
npm install            # dépendances du site et du serveur
```

Copier `backend/.env.example` en `backend/.env`, puis y mettre l'adresse de la base
(`DATABASE_URL`) et une clé secrète (`JWT_SECRET`). Ce fichier contient des secrets : il ne doit
**jamais** être envoyé sur GitHub (il est dans `.gitignore`).

```bash
npm run db:installer   # crée les tables et copie les données d'exemple
npm run dev            # lance le serveur (port 3000) et le site (http://localhost:4200)
```

## Faire une modification

1. Partir de la dernière version de `main` :

   ```bash
   git switch main
   git pull
   ```

2. Créer une branche par fonctionnalité, avec un nom clair :

   ```bash
   git switch -c feature/nom-de-la-fonctionnalite   # ou docs/… pour la documentation
   ```

3. Faire une modification ciblée, dans le style du projet : une page = un dossier dans
   `src/app/pages/`, les éléments réutilisés dans `src/app/components/`, les appels au serveur
   dans `src/app/services/`, les routes de l'API dans `backend/routes/`.

4. Ajouter les textes affichés dans les deux langues (`src/app/i18n/fr.ts` et `en.ts`).

## Vérifier avant de valider

```bash
npm run lint           # ESLint : erreurs, imports inutiles, accessibilité des templates
npm run format:check   # Prettier : mise en forme du code
npm run test:tout      # tests du site et du serveur
```

Tout doit passer avant de valider. Ajouter ou mettre à jour les tests quand le comportement change.

## Messages de commit

Un message court, en français, qui dit ce que la modification apporte. Exemples tirés du projet :

- `ajout de la recherche intelligente`
- `Réservation, paiement et confirmation`
- `Correction des contrastes`
- `README : pages, API et dépendances à jour`

## Ajouter la modification à `main`

```bash
git switch main
git merge --no-ff feature/nom-de-la-fonctionnalite -m "Fusion de feature/nom-de-la-fonctionnalite dans main"
git push origin main
```

`--no-ff` garde une trace de chaque fonctionnalité dans l'historique. Avant d'envoyer, faire
`git pull` pour récupérer le travail de l'autre membre de l'équipe.

## Bonnes pratiques

- Ne jamais publier de mots de passe, de clés ou de fichiers générés (`node_modules/`, `dist/`,
  `backend/.modeles/`).
- Mettre à jour le README quand l'installation ou les fonctionnalités changent.
- Éviter les changements de mise en forme sans rapport avec la modification.
