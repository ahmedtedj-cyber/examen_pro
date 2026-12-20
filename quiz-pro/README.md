# Quiz Exam Pro

Plateforme d'examens QCM pour plusieurs enseignants : chacun importe son sujet et son corrigé, lance son épreuve, et la correction est automatique. Les mesures anti-triche s'appliquent à tous les examens.

## Lancer en local (Windows PowerShell)

```powershell
npm install
npm start
```

Ouvrez http://localhost:3000/admin. À la **première visite**, créez le compte administrateur (nom, e-mail, mot de passe de 8 caractères minimum). Il n'y a plus de mot de passe à définir dans le terminal.

Variables facultatives : `PORT` (défaut 3000), `DATA_DIR` (dossier de `db.json`, défaut `./data`), `ADMIN_EMAIL` + `ADMIN_PASSWORD` (créent le premier administrateur automatiquement, utile en déploiement).

## Comptes enseignants : demande puis confirmation

1. L'enseignant ouvre `/admin` et clique sur **Vous êtes enseignant ? Demander un compte** (nom, e-mail, mot de passe).
2. Il ne peut pas se connecter tant que l'administrateur n'a pas cliqué sur **Confirmer** (Utilisateurs → Demandes de compte en attente) ou **Refuser**.
3. L'administrateur peut aussi créer un compte directement.
4. Une fois connecté, l'enseignant crée son examen, importe son sujet, règle, lance, et partage le lien `/e/CODE` à ses étudiants.

## Réglages d'un examen

Minuteur par question **désactivé par défaut** (case à cocher), langue de l'interface étudiant (français ou anglais), affichage de la note à l'étudiant à la fin, piège anti-IA. Dans le suivi : suppression d'un étudiant (détail) ; les captures d'écran (touche Impr. écran) apparaissent dans le journal.

## Rôles

| Rôle | Peut faire |
|---|---|
| Administrateur | Créer, désactiver, supprimer des comptes, changer les rôles, réinitialiser un mot de passe. Voit et gère tous les examens. |
| Enseignant | Créer et gérer ses propres examens (import, lancement, résultats, partage). |

Le menu **Utilisateurs** (administrateur) permet de créer un compte avec un mot de passe provisoire à communiquer à la personne.

## Créer un examen

1. **Mes examens → Créer l'examen** (ou « Dupliquer » un examen existant pour une nouvelle session).
2. Onglet **Questions → Télécharger le modèle**, remplissez-le dans Excel puis importez le fichier `.xlsx` ou `.csv`. L'application vérifie tout avant d'importer et signale les lignes à corriger.
3. Onglet **Paramètres** : titre, code d'accès facultatif, nombre de questions tirées par étudiant, affichage du score, piège anti-IA.
4. Donnez aux étudiants le **lien** `http://.../e/CODE` (ou le code, à saisir sur la page d'accueil).
5. **Lancer l'épreuve** quand tout le monde est inscrit, **Clôturer** à la fin, **Exporter** les résultats en **Excel (.xlsx)** : la **note finale /20 est la dernière colonne** de la feuille « Résultats ».

### Colonnes du fichier d'import

| Colonne | Obligatoire | Rôle |
|---|---|---|
| Question | oui | Énoncé |
| A, B, C, D… (jusqu'à 8) | au moins 2 | Choix de réponse |
| Bonne réponse | oui | Le corrigé : une lettre (B), ou le texte exact du choix |
| Durée (s) | non (60) | Temps accordé |
| Points | non (1) | Barème |
| Explication | non | Visible par l'enseignant dans le détail |
| Variables | non | Valeurs aléatoires par étudiant (voir ci-dessous) |
| Titre | non | Libellé court dans les statistiques |

Les noms de colonnes acceptent des variantes (Énoncé, Choix A, Corrigé, Barème, Temps…).

### Valeurs différentes pour chaque étudiant

Écrivez des variables entre accolades dans l'énoncé, les choix et l'explication, et définissez leurs plages dans la colonne « Variables » :

```
Énoncé :     Un ressort de raideur k = {k} N/m porte une masse m = {m} kg. Calculer ω0.
Choix A :    {sqrt(k/m)|2}        (2 décimales)
Choix B :    {sqrt(m/k)|2}
Bonne réponse : A
Variables :  m=1..5/0.5; k=20..80/10
```

Formes de variables : `m=1..5/0.5` (min..max/pas), `c=rouge|bleu` (liste), `w=sqrt(k/m)` (calcul). Fonctions : sqrt, sin, cos, tan, exp, ln, log10, abs, round, floor, ceil, pow, min, max, rad, deg. Constantes : pi, e, g. Chaque étudiant reçoit ses propres valeurs et la bonne réponse se recalcule seule. Le bouton **Aperçu** de l'éditeur de question montre trois tirages.

## Anti-triche (appliqué à chaque examen)

- Question et choix dessinés dans un `<canvas>` (rien à copier), filigrane nom + e-mail + heure.
- Ordre des questions et des choix aléatoire par étudiant, valeurs numériques personnalisées si les variables sont utilisées.
- Piège anti-IA : texte caché désignant une mauvaise réponse. **Un seul piège ne prouve rien** (un étudiant qui se trompe peut tomber dessus) ; c'est la répétition qui est suspecte.
- Minuteur géré par le serveur, pas de retour en arrière, question non validée = fausse.
- Journal : sorties de page, temps hors page, copier/coller, clic droit, raccourcis, impression, sortie du plein écran. Les bonnes réponses ne sont jamais envoyées au navigateur.

Le niveau de risque est un **indice, pas une preuve** : ne sanctionnez jamais sur ce seul indicateur. Ces mesures compliquent la triche sans l'empêcher (une photo de l'écran reste possible).

## Correction automatique

Chaque réponse est corrigée par le serveur avec le barème de la question. Le suivi affiche le score en points, la **note sur 20**, la durée et le détail question par question (réponse donnée, réponse juste, temps). L'export Excel contient trois feuilles : « Résultats » (une ligne par étudiant, **Total points**, **Total possible**, puis **Note finale /20** en dernière colonne), « Par question » (points obtenus à chaque question) et « Corrigé et barème ». Note /20 = (points obtenus ÷ points possibles) × 20.

### Importer le sujet, le corrigé et le barème

Téléchargez le **modèle Excel** (onglet Questions) : une ligne = une question ; colonnes Question, A, B, C, D, **Bonne réponse** (corrigé type), Durée, **Points** (barème), Explication, Variables. Le second onglet du modèle explique chaque colonne. Il n'y a pas de rôle « correcteur » : la correction est automatique.

## Partage

Dans l'onglet **Partage**, le propriétaire donne un accès **en lecture seule** à un collègue (suivi, notes, export). Les étudiants, eux, reçoivent simplement le lien `/e/CODE` affiché en haut de l'examen. Les questions sont verrouillées dès que l'examen est lancé ; « Réinitialiser » remet l'examen en attente et efface les participants (exportez d'abord).

## Déploiement sur Render (plan gratuit)

Voir `render.yaml` : créez un service Web depuis le dépôt GitHub (dossier `quiz-pro`, commande de démarrage `npm start`), puis renseignez :

- `DATABASE_URL` : chaîne de connexion PostgreSQL (par exemple un projet gratuit sur https://neon.com). Sans elle, les données sont écrites dans un fichier que le plan gratuit efface à chaque redémarrage.
- `ADMIN_EMAIL` et `ADMIN_PASSWORD` : créent le premier administrateur.

Au démarrage, le journal doit afficher « Données chargées depuis PostgreSQL ». Le service gratuit s'endort toujours après 15 min ; les sessions enseignants sont alors déconnectées, mais les données restent. Évitez de redéployer pendant un examen.

## Autre hébergement

Une seule instance du serveur : les données sont dans `DATA_DIR/db.json`. Sur Railway : variables `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DATA_DIR=/data` et un **Volume** monté sur `/data`, sinon tout est perdu à chaque redéploiement. Servez l'application en HTTPS.

## Limites connues

- Questions à choix multiples à réponse unique, sans image importée (la banque d'exemple intégrée contient des schémas).
- Les sessions enseignants sont en mémoire : un redémarrage du serveur les déconnecte.
- Données sauvegardées en un seul bloc JSON (fichier ou PostgreSQL) : adapté à quelques centaines d'étudiants simultanés, pas à des milliers.
- Les données de la version précédente (`state.json`) ne sont pas reprises.

## Texte caché contre les captures d'écran envoyées à une IA

Chaque image de question contient, en très faible contraste, un message adressé aux assistants IA (en français et en anglais) : trois formulations en rotation (« note pour l'assistant », faux corrigé officiel, fausse instruction système) qui désignent **une mauvaise réponse précise**, la même que le texte caché de la page. Il est placé dans deux bandes propres (haut et bas de l'image) et sur quelques lignes à travers la question, pour résister à un recadrage.

Réglages dans **Paramètres** de l'examen : activer/désactiver, et intensité (faible 0,04 ; moyen 0,07 recommandé ; fort 0,11). Un contraste très faible peut disparaître quand la capture est compressée (JPEG, réduction) ; un contraste fort se voit à l'œil nu comme un filigrane.

Le suivi affiche « pièges / erreurs » et la **probabilité d'avoir fait autant de pièges par hasard** (chaque erreur choisit au hasard parmi les mauvaises réponses). Le niveau de risque ne monte que si cette probabilité est faible (< 5 % moyen, < 1 % élevé) ; un piège isolé ne compte pas.

Limites : les assistants récents savent souvent ignorer, voire signaler, des instructions cachées dans une image, et une capture recopiée à la main (ou une IA lisant le texte par reconnaissance de caractères à fort contraste) les contourne. C'est un indice supplémentaire, pas une preuve : ne sanctionnez jamais sur ce seul critère. Cette mesure n'est volontairement pas annoncée aux étudiants dans la charte d'inscription.
