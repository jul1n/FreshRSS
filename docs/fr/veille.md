# Veille scientifique · Journal de développement

18 décembre 2026 · Branche veille · [Base FreshRSS 1.31.0](https://github.com/FreshRSS/FreshRSS/commit/09f4b078c8b93117f284072f345d56379250f51e)

## Phase 0 · Décisions et méthode

Conserver PHP et la compatibilité avec FreshRSS. Comparer les changements sur une base fixe avant de décider d’une réécriture. La cible de réduction de 50 % concerne notamment le paquet déployé. Garder les tests et les langues dans le dépôt. La simulation d’un paquet allégé ne constitue pas un gain livré.

L’inventaire initial couvre les bibliothèques embarquées, les dépendances, 571 tickets, les répétitions, les appels apparemment absents et la complexité par comptage des embranchements. La qualification des tickets sert à planifier le travail. Les appels dynamiques empêchent de déduire qu’une méthode est inutile de sa seule absence dans l’index. Reproduire les bugs avant clôture. Les résultats d’audit détaillés et les jeux de données de travail restent en dehors du dépôt.

## Phase 1 · Changements conservés

| Commit | Décision |
|---|---|
| e1ef10f | Mettre à jour PHPMailer et le verrou npm. Réexaminer les sept alertes du précédent audit. |
| c9c592b | Séparer les règles de recherche PHP et SQL. Le score des points d’entrée passe de 145 à 21 et de 123 à 9. La logique reste répartie dans les fonctions auxiliaires. |
| 3f12e36 | Éditer tools/i18n/edition/messages.json et régénérer les traductions natives avec tools/i18n/catalogue.php. |
| 2e80507 | Archiver les références par compte et conserver les provenances après purge. Importer les métadonnées Crossref par mois. Rapprocher uniquement les DOI explicites et cohérents. |

Le pilote a conservé 501 références après purge. Les 95 notices de janvier 2024 de Computers and Geotechnics restent distinctes après réimport. Aucun résumé dans cet échantillon. Aucune récupération de PDF sous abonnement. PHPUnit avant phase 2 comptait 960 réussites et un test ignoré. La connexion PostgreSQL via PDO reste à valider.

## Mise en route sur une copie de développement

Sauvegarder la base et data ensemble. Depuis la racine d’une installation configurée, remplacer alice par un utilisateur de test existant. L’activation est individuelle et reprend tous les flux du compte. Relancer --enable lors d’une migration du pilote. Le retour arrière nécessite une restauration cohérente du code, de la base et de data.

```sh
php cli/research.php --user alice --enable
python3 tools/research/crossref.py --user alice --issn 0266-352X --start 2024-01 --end 2024-01
php cli/research.php --user alice --search "CPTu"
```

Python 3 et curl sont réservés au collecteur. --refresh force le retraitement des mois terminés. Les marqueurs sont propres au compte. Protéger les exports et éviter les liens de flux contenant des secrets.

## Phase 2 · Première tranche

- 3a3d761 ajoute la pagination par groupe de DOI et la recherche lexicale PostgreSQL. La configuration simple conserve le vocabulaire technique. Les guillemets, OR et le signe moins permettent de construire une requête. Le mode littéral reste préférable pour un DOI, une norme ou un fragment.
- b95795b ajoute Bibliothèque dans la barre du lecteur authentifié. Accès direct via `?c=research&a=index`. Cartes ou liste, 20 notices par page, DOI copiable, références dépliables, synthèse vocale si une voix locale existe et export RIS de la page. Les libellés français et anglais se trouvent dans app/Models/research.json. Le tri est celui des clés bibliographiques.
- cfba9d4 rétablit la possibilité de relancer une actualisation après un échec de la requête initiale, en lien avec [9712](https://github.com/FreshRSS/FreshRSS/issues/9712).
- ae489b0 ajoute des noms accessibles aux commandes de la barre, en lien avec [4190](https://github.com/FreshRSS/FreshRSS/issues/4190). Aucun ticket amont clôturé.

### Deux index facultatifs

Sur PostgreSQL 19 UTF-8, lancer pendant une période de faible activité. Le premier index ne requiert aucune extension.

```sh
php cli/research.php --user alice --lexical
php cli/research.php --user alice --words '"pile foundation" OR piezocone'
```

Le second index, pour les fragments, s’active via `php cli/research.php --user alice --optimize` après installation de pg_trgm par l’administrateur. Le coût des index se multiplie par compte. Commencer par le lexical seul.

La phase 0 a relevé un gain proche de 49 fois pour le décompte d’un mot entier sur un million de lignes. La phase 1 a mesuré 63,22 puis 53,40 ms pour une recherche par fragments sur 100 501 lignes. Ces expériences ne prédisent pas le délai d’affichage de la bibliothèque. Le contrôle ciblé de phase 2 vérifie la création du GIN et une recherche simple en PostgreSQL autonome. La pagination SQLite renvoie 21, 21 et 15 lignes aux positions 0, 20 et 80 sur 95 notices, avec une ligne témoin pour le bouton Suivant.

## Suite

Regrouper les prochains contrôles après plusieurs lots de modifications. Comparer la pertinence, la latence, le poids des index, la consommation mémoire et le coût des écritures. Vérifier le parcours mobile, la séparation entre comptes, les échecs réseau et les imports RIS avant diffusion. À développer ensuite, filtres métier, tri chronologique, mode hors ligne avec effacement à la déconnexion, vues magazine et tableau, puis MCP avec permissions par compte. Aucun LLM intégré.
