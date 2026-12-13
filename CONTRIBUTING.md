# Contribuer à CINNOW

Merci de votre intérêt pour CINNOW ! Ce document explique comment
proposer des améliorations au projet.

## Avant de commencer

-   Vérifiez que vous disposez des droits d'accès nécessaires au dépôt.
-   Consultez le fichier README et les consignes déjà présentes dans le
    projet.
-   Si vous avez un doute sur un problème ou une fonctionnalité,
    échangez d'abord avec les responsables du projet.

## Installation et préparation de l'environnement

Les commandes exactes peuvent varier selon la structure actuelle du
projet. Commencez par :

1.  Installer les environnements et outils nécessaires au projet.

2.  Cloner le dépôt :

    ``` bash
    git clone https://github.com/dalibeaoui-lgtm/CINNOW.git
    cd CINNOW
    ```

3.  Lire le README ainsi que les instructions propres aux différents
    modules.

4.  Installer les dépendances dans le répertoire concerné, en utilisant
    le gestionnaire de paquets et le fichier de verrouillage déjà
    employés par le projet.

5.  Configurer les variables d'environnement locales à partir du fichier
    d'exemple fourni, s'il existe. Ne publiez jamais de mots de passe,
    clés API, jetons ou autres informations confidentielles.

## Réaliser une modification

1.  Mettre à jour votre copie locale :

    ``` bash
    git pull
    ```

2.  Créer une branche avec un nom explicite :

    ``` bash
    git switch -c docs/description-de-la-modification
    ```

3.  Effectuer une modification ciblée répondant à un besoin précis.

4.  Exécuter les vérifications prévues par le projet (tests, analyse du
    code, formatage, etc.).

5.  Vérifier les modifications avant de les valider :

    ``` bash
    git status
    git diff
    ```

## Conventions de messages de commit

Rédigez un message court et explicite. Exemples :

-   `docs: clarifier les instructions d'installation`
-   `fix: gérer les résultats de recherche vides`
-   `feat: ajouter un message de confirmation de réservation`
-   `test: tester la validation de l'inscription`

Choisissez un préfixe qui décrit réellement la modification. N'utilisez
pas `feat` ou `fix` pour une modification qui concerne uniquement la
documentation.

## Soumettre une pull request

1.  Envoyer votre branche vers GitHub :

    ``` bash
    git push -u origin docs/description-de-la-modification
    ```

2.  Ouvrir une pull request vers la branche principale du dépôt.

3.  Décrire clairement :

    -   Les modifications effectuées.
    -   Leur utilité.
    -   Les tests et vérifications réalisés.

4.  Ajouter un lien vers le ticket associé, s'il existe, et des captures
    d'écran pour les modifications d'interface lorsque cela est
    pertinent.

5.  Prendre en compte les remarques de revue et mettre à jour la pull
    request si nécessaire.

## Bonnes pratiques de contribution

-   Privilégiez des modifications ciblées et cohérentes avec le style du
    projet.
-   Évitez les changements de formatage ou les refactorisations sans
    rapport avec votre contribution.
-   Ajoutez ou mettez à jour les tests lorsque le comportement de
    l'application change.
-   Actualisez la documentation lorsque les procédures d'installation ou
    les fonctionnalités visibles par les utilisateurs évoluent.
-   Ne publiez pas de fichiers générés, de configurations locales ou de
    données confidentielles, sauf si le projet le demande explicitement.
-   Adoptez une attitude respectueuse et constructive lors des revues de
    code.

## Besoin d'aide ?

Si vous ne savez pas comment configurer le projet ou où intégrer une
modification, contactez les responsables du dépôt avant d'entreprendre
un changement important.

Merci de contribuer à l'amélioration de CINNOW !
