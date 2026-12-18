# Veille Mobile

Lecteur web mobile pour FreshRSS, sans APK. Cette version de développement est une extension utilisateur. Le lecteur FreshRSS d’origine reste disponible. Les changements de présentation, de recherche scientifique et de synthèse vocale sont isolés dans ce dossier.

## Architecture adoptée le 18 décembre 2026

- [edge](https://github.com/jul1n/FreshRSS/tree/edge) conserve la base officielle. Suivre les versions stables du projet pour le serveur de production. La branche de développement utilisée ici est un point de compatibilité, pas une recommandation de mise en production.
- [veille](https://github.com/jul1n/FreshRSS/tree/veille) garde les premiers travaux sur le cœur, les dépendances, les correctifs, le catalogue JSON, l’archive et le prototype intégré. Ne pas fusionner cette branche en bloc.
- [mobile](https://github.com/jul1n/FreshRSS/tree/mobile) contient uniquement des ajouts dans extensions/xExtension-VeilleMobile depuis la révision 90bf465. Aucun remplacement du lecteur, du routeur, du moteur de recherche, des dépendances ou des traductions du serveur. L’extension réutilise la session et les classes FreshRSS. Ces interfaces internes peuvent évoluer.
- Les objectifs de taille, de dépendances et de rapidité portent sur le client mobile. Mesurer séparément son JavaScript, son CSS, ses transferts, son rendu et sa mémoire. Aucun objectif de suppression de 50 % du code serveur.

## Installation sur une instance de test

1. Copier le dossier xExtension-VeilleMobile dans extensions/ de l’installation existante. Conserver une copie du dossier de l’extension hors de l’installation avant les mises à jour.
2. Activer « Veille Mobile » dans les extensions du compte. L’authentification FreshRSS doit être active. Ouvrir la session habituelle puis ajouter `?c=veille&a=index` à l’adresse du lecteur se terminant par /i/. Exemple pour un serveur publié sous /FreshRSS/p/ : `https://example.org/FreshRSS/p/i/?c=veille&a=index`.
3. Ouvrir Flux, Non lus ou Favoris. Le menu FreshRSS revient à l’interface d’origine. La lecture et les favoris utilisent les actions natives. L’extrait RSS est du texte brut limité à 4 000 caractères. La voix locale dépend du navigateur.
4. Le navigateur mémorise uniquement le choix d’affichage dans le stockage local de cette extension. Les exports RIS et HTML sont des téléchargements explicites. Leur contenu demeure sur l’appareil après déconnexion. Les notices sélectionnées concernent la page courante. L’export HTML ne charge aucun script, image distante ni document sous abonnement.

## Bibliothèque facultative

Les trois premières vues ne nécessitent aucune migration. Le quatrième onglet requiert une activation par compte. Sauvegarder la base et data avant activation. Depuis la racine FreshRSS, sous le compte système de l’application, remplacer alice par un utilisateur de test.

```sh
D=extensions/xExtension-VeilleMobile/cli
php "$D/research.php" --user alice --enable
python3 "$D/crossref.py" --user alice --issn 0266-352X --start 2024-01 --end 2024-01
php "$D/research.php" --user alice --search CPTu
```

- SQLite ou PostgreSQL 19 UTF-8. --enable crée ou met à jour une table auxiliaire par compte et reprend les entrées présentes. Relancer avant les purges pour capter les nouveautés. Les notices déjà archivées survivent à la purge standard des flux. Les opérations de restauration, migration ou suppression du compte doivent inclure cette table. Les protections contre un import destructif du prototype intégré ne sont pas appliquées au serveur officiel.
- --live installe en option des déclencheurs sur la table des entrées. Ce mode couple les écritures à l’archive. Préférer les instantanés pour minimiser le risque à la mise à jour. Relancer --enable avant désactivation ou mise à niveau pour retirer les déclencheurs et conserver les références. Désactiver l’extension seule ne supprime pas les données.
- PostgreSQL accepte --lexical pour le GIN sur les mots, puis --words "pile OR piezocone". Utiliser --search pour les fragments et les DOI. --optimize ajoute l’index trigramme si pg_trgm est déjà installé. Le gain historique proche de 49 fois concernait un décompte sur un mot entier. Aucune extrapolation au chargement du lecteur.
- Ne pas faire fonctionner le prototype intégré et cette extension sur deux versions différentes de la même base. La table de recherche est commune aux deux versions.

## MCP local expérimental

Une commande par compte, lancée par un opérateur de confiance avec les droits du processus FreshRSS. Aucune écoute réseau. Ne pas déléguer un accès au terminal. Le processus peut mettre à jour les clés de regroupement des références mais l’outil client expose uniquement la recherche.

```sh
FRESHRSS_USER=alice php extensions/xExtension-VeilleMobile/cli/research-mcp.php
```

Configurer le client stdio avec la commande php, le chemin absolu du script et la variable FRESHRSS_USER. L’outil search_publications accepte query, mode, year, doiOnly, limit (1 à 20) et offset. Les résultats incluent titre, auteur, revue, DOI et date. Aucun accès SQL arbitraire. L’authentification distante par utilisateur et par client reste à développer.

## Journal et suite

Le premier prototype a servi à explorer les dépendances, les 571 tickets, le moteur de filtres et la préservation des publications. Le lecteur mobile a ensuite été extrait dans cette extension. Les libellés de l’interface mobile se trouvent dans lib/research.json en français et anglais. Le catalogue général est conservé sur la branche expérimentale.

Contrôles ciblés sur une copie de développement avec SQLite : rendu PHP d’une page de 20 références et d’un flux avec un article fictif, reprise par instantané et absence de déclencheurs automatiques après --enable. À vérifier sur téléphone et après mise à jour FreshRSS : connexion, actions de lecture, favoris, exports, lecture vocale, consommation réseau et isolation des comptes. Prochains lots : tri et dossiers métier, cache hors ligne cloisonné, synchronisation des actions, installation PWA et MCP distant. Aucun audit global relancé.
