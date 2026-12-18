# Strates 0.3 · Remplacer Feedly sur Android et ordinateur

18 décembre 2026 · Branche [mobile](https://github.com/jul1n/FreshRSS/tree/mobile) · Nom de travail provisoire

## Décision

Option B. Une interface web statique et installable, un adaptateur JSON dans l’extension utilisateur Veille Mobile et les sessions FreshRSS. Le lecteur et le serveur se mettent à jour séparément. La version 0.3 demande encore une origine HTTPS commune et l’extension. Un serveur FreshRSS qui offre uniquement l’API Google Reader ne suffit pas. Le client ne collecte aucun mot de passe.

Le serveur conserve ses écrans, ses dossiers, ses comptes, ses flux et les états de lecture. L’extension fournit les données et l’archive optionnelle. L’interface de secours 0.2 reste disponible. Aucun nouveau framework ni compilation du client. L’objectif de réduction de taille porte sur la partie mobile. Les sources sont issues du prototype FreshRSS sous AGPL, sans reprise de code Android.

## Comparatif fonctionnel de référence

Grille reconstruite à partir du cadrage et des produits ci-dessous. Elle compare des fonctions documentées. Aucune mesure chronométrée des produits concurrents.

| Référence | Ce qui motive le choix | Décision pour Strates |
|---|---|---|
| [Feedly](https://docs.feedly.com/article/276-how-do-i-change-the-views-of-my-feeds-and-source) et [clavier](https://docs.feedly.com/article/81-what-are-the-keyboard-shortcuts) | Variantes de présentation, tri rapide sur ordinateur | Cartes, liste, magazine et tableau. Navigation au clavier. |
| [Read You](https://github.com/ReadYouApp/ReadYou) | Interface Android Kotlin et Compose | Reprendre les interactions utiles. Un portage des écrans et du stockage demanderait une réécriture pour le navigateur. |
| [FeedMe](https://play.google.com/store/apps/details?id=com.seazon.feedme) | Lecture hors ligne sur téléphone | Export autonome livré. Cache privé de contenus et resynchronisation à développer. |
| [Inoreader](https://www.inoreader.com/features/filters) | Filtres et règles | Réutiliser la syntaxe FreshRSS. Règles métier, synonymes et détection du bruit à venir. |
| [Fluent Reader](https://github.com/yang991178/fluent-reader) | Lecteur de bureau avec [synchronisation](https://github.com/yang991178/fluent-reader/wiki/Support) | Référence pour le PC. Éviter la distribution d’une application de bureau supplémentaire. |
| [FreshRSS](https://github.com/FreshRSS/FreshRSS) | Comptes, collecte, recherche et API | Rester compatible avec le serveur amont. L’interface native demeure disponible pour l’administration. |

## Couverture des besoins

| Fonction | État dans ce lot |
|---|---|
| Flux, non lus, favoris, dossiers, tri ascendant ou descendant | Implémentés. Tri des flux selon ordre des identifiants, bibliothèque selon date de publication. |
| Navigation tactile et clavier | Balayage horizontal pour tourner la page. J et K parcourent les articles, / cible la recherche, S inverse le favori et M l’état lu après sélection au clavier. |
| Affichage personnalisé | Quatre présentations, préférence locale par numéro de dossier et pour l’archive. Préférences partagées entre comptes du même navigateur. Thème clair ou sombre selon le système. |
| Lecture | Extrait RSS en texte brut limité à 4 000 caractères, résumé Crossref disponible, lien vers l’éditeur, partage natif et voix locale si disponibles. Le contenu payant dépend de la session éditeur. |
| PWA | Manifeste, icônes et cache des fichiers publics. Le navigateur détermine si l’installation est proposée. |
| Hors ligne | Export HTML autonome de la sélection ou de la page, sans images. Les fichiers téléchargés restent sur l’appareil après déconnexion. Pas de cache automatique de notices privées. |
| Recherche scientifique | Recherche littérale et DOI, filtre année, présence DOI, provenance, références et GIN lexical PostgreSQL en option. |
| Sauvegarde bibliographique | Export RIS de la sélection ou de la page. Import à valider avec Zotero. |
| MCP | Outil local de recherche des métadonnées par compte. Accès distant et autorisations déléguées à développer. |
| Prochains lots | Cache texte et images isolé par compte, synchronisation des actions, règles géotechniques et étiquettes, annotations, PDF autorisés, corrections et rétractations, collections partagées et droits MCP. |

## Installation de développement

1. Sauvegarder l’instance puis extraire le ZIP hors du répertoire public. Laisser le serveur officiel en place. Copier xExtension-VeilleMobile dans FreshRSS/extensions/ ou remplacer la copie 0.2. Activer Veille Mobile pour le compte de test. Utiliser une instance avec authentification.
2. Copier uniquement le contenu du dossier veille dans FreshRSS/p/veille/ ou servir ces mêmes fichiers statiques à côté de la route i/ par alias du serveur web. Seuls ces fichiers sont publics. Préférer un alias séparé pour éviter un effacement pendant une mise à jour. Utiliser HTTPS et les bons types MIME pour JavaScript et le manifeste.
3. Vérifier depuis la session FreshRSS que la route i/?c=veille&a=data retourne une réponse JSON version 1. Ne jamais publier cette réponse qui contient un jeton de session anti-CSRF. Si le chemin diffère, adapter config.js avant installation. Rester sur le même domaine, protocole et port. Incrémenter la version du cache dans sw.js à chaque modification des ressources.
4. Ouvrir veille/ avec la barre oblique finale. Si nécessaire, ouvrir FreshRSS dans le même navigateur, se connecter puis actualiser le lecteur. Utiliser le menu d’installation du navigateur lorsqu’il est proposé. Aucun APK.
5. Pour la bibliothèque, consulter le README de l’extension. L’archivage se configure séparément pour chaque utilisateur sur SQLite ou PostgreSQL. Les instantanés sont à renouveler avant les purges. Le mode --live est facultatif. Pour le retirer, exécuter --enable avant de désactiver l’extension.

## Contrôles limités du lot

L’API a produit 20 notices sur une copie SQLite en appelant directement le contrôleur. Dans Chromium, une réponse enregistrée a servi au rendu français à 390 et 1 280 pixels. Les deux vues ont affiché 20 notices sans débordement horizontal du document. La touche J a donné le focus à un article. Le service worker était désactivé pour ce contrôle. Les onze ressources statiques pèsent 55 794 octets, dont 19 638 octets de JavaScript et CSS avant compression, hors données des articles. Ces volumes ne mesurent pas la latence.

À contrôler sur appareil avant usage réel : connexion et déconnexion, installation, fonctionnement du cache, erreur réseau pendant une modification, cohérence des favoris entre téléphone et PC, changement de compte, comportement après mise à jour FreshRSS. Aucun déploiement sur le VPS. Reporter le comparatif de performance complet au prochain audit groupé.
