# Strates 0.5 · Guide du lecteur et de la passerelle MCP

18 décembre 2026 · [Branche mobile](https://github.com/jul1n/FreshRSS/tree/mobile) · Version de développement

## Installation ou mise à niveau

Extraire le paquet hors du répertoire public. Sur une copie de FreshRSS avec authentification, mettre xExtension-VeilleMobile dans extensions/ et activer Veille Mobile pour le compte. Publier uniquement veille/ à côté de la route i/ sur la même origine HTTPS. Ajuster veille/config.js si nécessaire. Les deux composants doivent être à jour. Fermer tous les onglets, relancer en ligne puis vérifier le lecteur avant de partir hors connexion. Conserver les données de navigation pendant la mise à jour. Un effacement du stockage du navigateur efface également les notes.

Le lecteur reste séparé du serveur. Aucun fichier du cœur FreshRSS à remplacer. La mise à jour conserve le format de stockage chiffré 0.4. Les sections antérieures en annexe décrivent les décisions initiales et la prise en main.

## Les huit ajouts

1. **Lecture mobile.** Ouvrir Lecture sur une notice avec extrait. Balayer horizontalement ou utiliser les flèches pour passer au texte suivant ou précédent. Agrandir le texte, fermer la fenêtre ou remonter en haut de page. La navigation principale reste visible sur petit écran.
2. **Recherches enregistrées.** Déverrouiller le stockage local depuis Sur cet appareil. Régler la recherche et ses filtres, puis enregistrer sous un nom. Cliquer sur ce nom pour relancer la requête. Le contenu des résultats peut évoluer. Il ne s’agit pas d’une alerte programmée.
3. **Règles.** Saisir un nom puis une expression par ligne dans Mes règles thématiques. Exemple : « Fondations spéciales » avec « micropieu », « drilled shaft » et « barrette » sur trois lignes. Une seule correspondance suffit. Cliquer sur une règle pour la modifier. Les règles ne modifient pas les articles FreshRSS. Le filtre opère sur la page en ligne ou sur l’ensemble de la sélection locale.
4. **Collections et notes.** Sélectionner la notice puis choisir Enregistrer hors ligne. Dans Sur cet appareil, ouvrir Collections et notes. Saisir les collections séparées par une virgule. Ajouter une note et sélectionner une citation ou la saisir. Enregistrer. La première occurrence exacte de cette citation est surlignée dans l’extrait. Les notes et citations sont recherchables localement. Un seul champ note et une citation par notice. Le surlignage du PDF n’est pas intégré.
5. **Images.** Dans Images et PDF hors ligne, importer un fichier local ou demander explicitement la miniature HTTPS disponible dans le flux. Accepte PNG, JPEG, WebP et GIF, jusqu’à 5 Mio et 20 millions de pixels par fichier. Le fichier est chiffré séparément puis relu à la demande.
6. **PDF.** Les liens et pièces jointes PDF HTTPS détectés sont ouverts par le lecteur du navigateur. Sur la copie locale, télécharger si le site le permet ou importer manuellement une copie autorisée. Limite de 24 Mio par PDF et huit pièces jointes par notice, images comprises. L’accès direct dépend des règles CORS du site. Les requêtes automatiques de fichiers n’utilisent pas les cookies éditeur. Une ouverture dans un lecteur externe peut laisser une copie indépendante.
7. **Bibliographie.** Dans Bibliothèque, ouvrir Détails bibliographiques. Les données disponibles comprennent éditeur, type, volume, numéro, pages, date en ligne ou imprimée, ORCID, ISSN et relations déclarées par Crossref. Les champs absents restent vides. Une relation ne suffit pas à conclure qu’un article est rétracté. Import manuel par DOI depuis la racine FreshRSS après activation du registre, avec Python 3.10+, curl et PHP CLI.

```sh
D=extensions/xExtension-VeilleMobile/cli
php "$D/research.php" --user alice --enable
python3 "$D/enrich.py" --user alice 10.1016/j.compgeo.2023.105802
```

8. **MCP.** Le serveur stdio continue à fonctionner. La passerelle HTTP facultative est décrite ci-dessous. Elle propose une lecture limitée des données serveur. Les recherches sauvegardées, règles, collections personnelles, notes, images et PDF restent dans le navigateur. Ils ne sont pas transmis à MCP. La déconnexion de Strates ou l’effacement du stockage supprime ces éléments locaux. Le RIS et le HTML ne sauvegardent pas le carnet personnel.

## Passerelle HTTP de développement

Le script Python écoute uniquement 127.0.0.1. Utiliser un utilisateur système dédié ayant les droits nécessaires sur FreshRSS. Le répertoire des autorisations doit rester privé, hors du site et de l’installation. Une autorisation correspond à un compte et à un client. La commande issue affiche une fois le secret et l’identifiant de révocation. Stocker le secret dans le gestionnaire du client. Ne pas le mettre dans une URL, le dépôt ou une discussion.

```sh
D=extensions/xExtension-VeilleMobile/cli
GRANTS="$HOME/.strates-grants"
python3 "$D/gateway.py" issue --dir "$GRANTS" --user alice --client bureau --days 14 --tools search_articles,get_article,get_references
python3 "$D/gateway.py" serve --dir "$GRANTS" --origin https://veille.example.org --port 8765
```

Pour révoquer, remplacer la valeur entre guillemets par l’identifiant reçu, distinct du secret.

```sh
python3 "$D/gateway.py" revoke --dir "$GRANTS" --id "IDENTIFIANT_DE_REVOCATION"
```

Exemple de bloc Nginx pour une instance de test déjà protégée par HTTPS, à adapter au domaine de déploiement. Limiter les appels et la concurrence au niveau du frontal. Ne publier ni le port interne ni le répertoire cli.

```nginx
location = /mcp {
    client_max_body_size 48k;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Authorization $http_authorization;
    proxy_pass http://127.0.0.1:8765;
}
```

Le client utilise POST sur /mcp avec Authorization Bearer, JSON et une version de protocole acceptée. Réponses JSON sans canal SSE. Versions sélectionnables 2025-03-26, 2025-06-18 et 2025-11-25. Accès par jeton statique expirant de 1 à 90 jours, sans parcours OAuth. Chaque requête appelle un nouveau processus PHP. Passerelle prévue pour essais individuels, sans garantie de débit ni validation avec les clients imposant OAuth.

| Outil | Données |
|---|---|
| search_articles | Recherche sur notices du registre avec query, mode, year, doiOnly, limit et offset |
| search_publications | Alias historique, à autoriser séparément |
| get_article | Notice et métadonnées par DOI, sans texte intégral |
| get_references | Liste de DOI cités disponibles |
| list_collections | Noms et identifiants des dossiers FreshRSS, sur autorisation explicite |

La désactivation de l’extension web ne coupe pas la passerelle CLI. Révoquer les jetons et arrêter le service avant de retirer un compte. Aucun déploiement externe effectué.

## Contrôles de ce lot

- Chromium avec réponse API contrôlée, mode lecture, recherche sauvegardée, règle personnalisée, note, citation, ajout d’une image et d’un fichier de test au format PDF. Image et note retrouvées après rechargement sans réseau. Le rendu d’un PDF réel dans un lecteur Android reste à valider.
- Test sur une copie SQLite, import Crossref par DOI et correction de l’appel PHP obsolète pour les auteurs.
- HTTP local, initialisation, liste des outils, cinq appels, rejet d’une permission absente et refus HTTP 401 après révocation. Ni DNS, ni TLS externe, ni connexion à un client MCP distant réel testés.
- Audit global différé. Avant production, vérifier sur téléphone les limites de stockage, l’export des données personnelles, les performances, le comportement multiappareil et la configuration du proxy.

---

# Annexe historique · Strates 0.4 · Lecture hors ligne et classement technique

18 décembre 2026 · [Branche mobile](https://github.com/jul1n/FreshRSS/tree/mobile) · Version de développement

## Mise à jour depuis la version 0.3

Mettre à jour ensemble le dossier public veille et l’extension xExtension-VeilleMobile. Conserver le chemin de l’API dans config.js si le serveur utilise un chemin personnalisé. Fermer tous les onglets du lecteur puis le rouvrir en ligne pour laisser le nouveau service worker prendre la main. Aucun changement du cœur FreshRSS. Le serveur requiert l’authentification active et la même origine HTTPS que le lecteur. Les instructions d’installation et le comparatif de départ figurent ci-dessous.

## Préparer une lecture dans le train

1. Sur un appareil personnel, ouvrir « Sur cet appareil ». Créer une phrase locale de dix caractères ou plus, longue, unique et distincte du mot de passe du serveur. L’utiliser pour chaque déverrouillage local. La phrase reste en mémoire pendant la dérivation de clé. Le client ne l’envoie pas au serveur.
2. Ouvrir Flux ou Bibliothèque. Cocher les notices puis choisir « Enregistrer hors ligne ». Sans sélection, la page affichée est enregistrée. Vérifier le nombre de notices et le volume chiffré. La limite choisie pour ce lot est de 500 notices par compte et appareil.
3. Revenir sur « Sur cet appareil ». Sans réseau, le dernier espace local utilisé sur ce navigateur est proposé. La phrase est requise après rechargement. Rechercher un terme, choisir un thème ou changer de vue. Les extraits RSS sont limités à 4 000 caractères. Les résumés scientifiques dépendent des métadonnées fournies. Les images, les PDF et les pages des éditeurs ne sont pas téléchargés.
4. Les boutons lu et favori concernent les articles RSS disposant d’un identifiant FreshRSS. L’espace déverrouillé conserve les actions dans la file locale. L’état souhaité le plus récent remplace les demandes précédentes du même type pour le même article. Après reconnexion, garder le lecteur ouvert et vérifier que le compteur revient à zéro. Utiliser Synchroniser si nécessaire. Une session expirée peut nécessiter une nouvelle connexion.
5. Pour laisser les copies sur cet appareil, utiliser Verrouiller. Ce bouton ferme l’espace local sans fermer la session FreshRSS. Le bouton Déconnexion de Strates efface le stockage local du compte après confirmation, y compris les actions restantes. Les téléchargements HTML et RIS restent sur le disque. Une déconnexion via un autre client ne supprime pas à distance le stockage du navigateur.

## Fonctionnement et limites

- IndexedDB contient un enregistrement chiffré par compte. Le navigateur dérive la clé par PBKDF2-SHA256 avec sel aléatoire et 600 000 itérations puis utilise AES-GCM. Le dernier identifiant opaque et les préférences d’affichage restent dans le stockage local. Les réponses API et jetons anti-CSRF sont exclus du cache du service worker. La fonctionnalité suppose Web Crypto, IndexedDB et Web Locks.
- Un oubli de phrase implique la suppression des copies locales et leur recréation depuis le compte connecté. Le stockage navigateur peut être évincé. La sauvegarde durable reste celle du serveur.
- Le serveur contrôle la session, le jeton anti-CSRF et l’identité du compte à chaque écriture. Une action en attente peut remplacer un choix effectué sur un autre appareil. Un article déjà purgé est comptabilisé comme disparu. Aucune synchronisation en arrière-plan lorsque le navigateur est fermé.
- Les 18 thèmes dans topics.json sont modifiables. La règle recherche des expressions en français et anglais dans le titre et l’extrait, en ignorant accents, casse et ponctuation. Plusieurs thèmes peuvent correspondre. Le survol d’une étiquette donne le terme normalisé. Les étiquettes sont des suggestions locales, sans écriture de tags dans FreshRSS. En ligne, le filtre agit sur les 20 notices de la page. Hors ligne, il agit sur toutes les notices enregistrées. Les sigles et termes génériques peuvent produire des faux positifs.

## Contrôles ciblés

Chromium avec données de test et API simulée. Enregistrement, blocage réseau, modification d’un favori, rechargement sans aucune requête réseau aboutie, déverrouillage, reprise de la file et changement de compte. Une action a été envoyée à la reconnexion. Vérification PHP séparée sur une copie SQLite avec un article fictif. Le même état appliqué deux fois a conservé le favori. Un identifiant de compte erroné a reçu HTTP 403. Ces contrôles ne remplacent pas une validation complète avec sessions réelles, Android et le VPS.

## Suite

Priorités restantes : cache des images autorisées, synchronisation entre plusieurs appareils et gestion des conflits, indexation thématique de la bibliothèque entière, annotations et collections, documents PDF et autorisations MCP distantes. L’audit de performance global est différé.

---

# Annexe historique · Comparatif et installation 0.3

18 décembre 2026 · Branche [mobile](https://github.com/jul1n/FreshRSS/tree/mobile) · Nom de travail provisoire

## Décision

Option B. Une interface web statique et installable, un adaptateur JSON dans l’extension utilisateur Veille Mobile et les sessions FreshRSS. Le lecteur et le serveur se mettent à jour séparément. La version 0.3 demande encore une origine HTTPS commune et l’extension. Un serveur FreshRSS qui offre uniquement l’API Google Reader ne suffit pas. La connexion FreshRSS reste gérée par le serveur.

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
