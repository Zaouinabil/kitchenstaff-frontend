# Audit des données et procédure de dump — 24 novembre 2026

Ce document complète le bilan technique du TFE Kitchenstaff. Il décrit le code réellement lu, les contrôles MySQL effectués en transaction **READ ONLY**, l'export SQL produit et la validation restant à effectuer. **Aucune modification de données ou de schéma, création de base ou restauration n'a été effectuée pendant cet audit. Le dump a été exporté, mais sa restauration n'est pas encore validée.**

## Périmètre et preuves

- Backend local inspecté : `/Users/nabilzaoui/Downloads/Projet Intelij/Kitchenstaff`, commit initial `aac8898`.
- Frontend local : `/Users/nabilzaoui/kitchenstaff-frontend`.
- Références de lignes ci-dessous : état du backend au début de l'audit. Le lot de corrections a été préparé et validé dans `/private/tmp/kitchenstaff-audit-backend-20261124` ; le bilan principal précise son application finale au dépôt original.
- Les clients `mysql` et `mysqldump` sont présents, version 9.6.0. Les options de dump proposées ont été vérifiées dans l'aide du client installé.
- Contrôle réel en lecture seule : base `kitchenstaff_db`, serveur MySQL 9.6, quatre tables InnoDB. Comptages, clés primaires, deux contraintes d'unicité et trois clés étrangères vérifiés ; détails ci-dessous. L'export a réussi ; les droits et le déroulement d'une restauration restent à vérifier.
- Aucun fichier SQL de dump, migration Flyway/Liquibase ou script de restauration trouvé dans le backend au début de l'audit. Un dump local privé a ensuite été produit ; caractéristiques ci-dessous.

## Modèle implémenté et limites

| Table déclarée par JPA | Contraintes et relations déclarées dans le code |
| --- | --- |
| `users` | Identifiant auto-incrémenté ; nom, email, mot de passe, rôle et indicateur actif obligatoires ; email unique. |
| `categories` | Identifiant auto-incrémenté ; nom obligatoire et unique, limité à 100 caractères ; description facultative, 255 caractères. |
| `items` | Nom obligatoire, 120 caractères ; unité obligatoire, 30 caractères ; indicateur actif obligatoire ; `category_id` obligatoire vers `categories`. |
| `tasks` | Date, statut, priorité et date de création obligatoires ; quantité facultative `DECIMAL(10,2)` ; commentaire de 255 caractères ; `item_id` obligatoire vers `items` ; `user_id` facultatif vers `users`. |

Sources : `src/main/java/be/kitchenstaff/entity/{User,Category,Item,Task}.java`. Les associations utilisent `ManyToOne(fetch = LAZY)`.

Le contrôle réel de `kitchenstaff_db` confirme les quatre tables, une clé primaire sur chacune, les unicités `users.email` et `categories.name`, ainsi que les clés étrangères `items.category_id → categories.id`, `tasks.item_id → items.id` et `tasks.user_id → users.id`. Les trois contrôles d'orphelins donnent **zéro** : aucune préparation sans catégorie existante, aucune tâche sans préparation existante, aucune référence utilisateur non nulle vers un utilisateur absent. Cela valide ces relations à l'instant du contrôle ; l'export décrit ci-dessous a réussi, sa restauration reste à vérifier séparément.

`Role`, `TaskStatus` et `TaskPriority` sont des enums Java, pas des tables supplémentaires. `Menu`, `MenuItem` et `DailyMenu` sont des classes ébauchées sans annotation `@Entity`, sans repositories et sans workflow opérationnel. **Elles ne représentent pas des tables JPA implémentées et ne constituent pas une fonctionnalité terminée.** Une table éventuellement découverte sur un serveur doit cependant être inventoriée, même si elle ne correspond plus au code.

Aucun modèle d'établissement ou d'abonnement, ni intégration Stripe, n'a été trouvé. Le modèle économique par établissement reste donc à relier à une implémentation réelle.

## Volume de données : exigences et constat

Le fichier `src/main/java/be/kitchenstaff/config/DataSeeder.java` prévoit les volumes suivants. Il recherche des données déjà présentes avant insertion : il ne fixe donc pas le nombre total de lignes d'une base existante.

| Table | Données définies par le seeder | Nombre réel lu dans MySQL | État du seuil de 100 lignes |
| --- | ---: | ---: | --- |
| `categories` | 7 catégories nommées | **7** | Exception de table naturellement limitée à justifier explicitement auprès du professeur, ou atteindre 100 si demandé. |
| `items` | 32 préparations nommées | **100** | Seuil atteint dans la base actuelle. |
| `users` | 18 utilisateurs nommés | **120** | Seuil atteint dans la base actuelle. |
| `tasks` | 200 tentatives d'insertion déterministes | **232** | Seuil atteint dans la base actuelle. |

Les tâches du seeder portent des dates entre le **27 juillet et le 23 août 2026**. Les données réellement présentes couvrent le **6 mai au 15 novembre 2026**, avec **zéro tâche le 26 novembre** au moment du contrôle. Pour la démonstration, préparer des tâches à la date choisie dans une base de démonstration distincte, sans déplacer les tâches existantes. Le seeder seul ne reproduit pas les volumes actuels ; le dump doit donc être produit à partir d'une base de démonstration dont le contenu a été explicitement validé.

Dans le code initial audité, le seeder s'exécutait au démarrage sans profil explicite et créait notamment des comptes privilégiés avec un mot de passe commun codé en dur. Le test `@SpringBootTest` initial pouvait charger la base réelle. Le lot de stabilisation désactive le seeder par défaut via `app.demo.seed`, externalise son secret et isole les tests sur H2 avec le profil `test` (`src/test/resources/application-test.properties`). Les mutations de tâches sont transactionnelles et les filtres sont désormais cumulés, avec périmètre COMMIS imposé côté serveur. **Vérifier l'application effective de ce lot au backend utilisé pour la démonstration avant de lancer les tests ou le seeder.** Aucune valeur de mot de passe n'est reproduite ici.

## Export SQL produit et limites

L'export des données existantes de `kitchenstaff_db` a réussi avec `mysqldump` (code de sortie 0), structure, données et triggers demandés, `--single-transaction` et `--skip-add-drop-table`.

- Destination de livraison locale : [Kitchenstaff/.local/kitchenstaff-tfe-20261124.sql](</Users/nabilzaoui/Downloads/Projet Intelij/Kitchenstaff/.local/kitchenstaff-tfe-20261124.sql>).
- Taille vérifiée à l'export : **60 132 octets**.
- Inspection structurelle : quatre tables créées, quatre tables contenant des instructions d'insertion, trois clés étrangères.
- Empreinte SHA-256 : `0689ff73d0e88e3f77211c88b643221aca6a96048e9930fd87e35dbd632621fe`.
- Fichier privé, permissions `600`, ignoré par Git. Son contenu n'est pas reproduit dans ce document.

Cet export constitue un artefact réel, pas une preuve de restauration réussie. **La restauration n'a pas été effectuée et le caractère entièrement synthétique des données existantes n'a pas été certifié.** Avant remise ou partage, revoir les données, justifier l'exception des sept catégories, puis restaurer et vérifier le dump dans une nouvelle base isolée. Si la revue nécessite une version synthétique distincte, la préparer sans modifier les données de la base d'origine et produire un nouvel export avec sa propre empreinte.

## Problèmes prioritaires, corrections et tests

| Priorité | Fichiers concernés et problème | Correction nécessaire | Validation attendue |
| --- | --- | --- | --- |
| P0 initial, corrigé dans le lot | `service/TaskService.java:91–177,203–210` ; `resources/application.properties:14` : mutations initialement sans transaction de service, conversion DTO utilisant des relations différées et `open-in-view=false`. | `@Transactional` ajouté au service ; transactions de lecture conservées. | Test d'intégration ajouté avec item, catégorie et utilisateur réellement persistés, OSIV désactivé : mutations et DTO complets. Résultats du lot dans le bilan principal ; scénario MySQL à rejouer sur la restauration. |
| P0 initial, correction préparée | `config/DataSeeder.java:26–30,123–128,165–175` ; `KitchenstaffApplicationTests.java:6` : seeding initialement inconditionnel et test de contexte non isolé. | Lot de stabilisation : seeder désactivé par défaut, secret externe et tests H2. Vérifier que le backend exécuté utilise bien ce lot. | Un démarrage normal ne crée aucune donnée de démo ; tests sur base jetable ; aucun accès à la base existante. |
| P0 remise, export préparé | Dump local produit, restauration non validée. La base réelle atteint 120 utilisateurs, 100 préparations, 232 tâches ; 7 catégories restent à justifier. Le seeder seul ne reproduit pas ces volumes. | Revoir les données à remettre, documenter l'exception catégories, restaurer dans une nouvelle base isolée. Produire une version synthétique distincte si nécessaire. | Comparaison des comptages et contraintes avant/après, zéro référence orpheline et application fonctionnelle sur la restauration. |
| P1 | `config/DataSeeder.java:30,182–195` et contrôle MySQL : zéro tâche réelle le 26 novembre. | Préparer un scénario à la date de défense ou sélectionner explicitement une date contenant des données. | Liste et dashboard affichent les mêmes données et totaux pour la date du scénario. |
| P1 | `entity/Item.java:17`, `service/ItemService.java:45–56,64`, `dto/UpdateItemRequest.java:12–19` : unicité du nom vérifiée uniquement à la création ; aucune unicité JPA ; limites de longueur absentes à la modification. | Harmoniser validation et règle métier sur création/modification. Examiner les doublons avant toute éventuelle migration de contrainte. | Noms trop longs, unité trop longue, renommage vers un nom déjà présent et créations concurrentes. |
| P1 | `dto/CreateTaskRequest.java:27–29`, `dto/UpdateTaskRequest.java:28–30`, `entity/Task.java:34` : règles `> 0` et `>= 0` redondantes, précision et borne absentes. | Fixer une règle métier unique ; aligner la validation sur `DECIMAL(10,2)`, par exemple `@Digits(integer=8, fraction=2)` ; préciser le traitement de `null`. | Quantité nulle, zéro, négative, trois décimales, maximum accepté et dépassement : résultat explicite, pas d'erreur SQL imprévue. |
| P1 | `service/TaskService.java:91–138` : pas de contrôle d'activité lors d'une nouvelle affectation. | Refuser l'affectation à un compte ou une préparation inactive, tout en préservant l'historique existant. | Création/édition avec références inactives ; consultation de tâches historiques encore possible. |
| P1 | `controller/CategoryController.java`, `service/CategoryService.java:20–41` : lecture et création uniquement. | Compléter l'édition nécessaire au back-office ; définir le comportement des catégories déjà référencées avant toute suppression. | Rôles, doublons et conservation des préparations/tâches liées. |
| P1 | Absence de classes de paiement/établissement et de dépendance Stripe dans `pom.xml`. | Implémenter le parcours Checkout test demandé et son rattachement à un établissement ; confirmation fiable côté serveur. | Succès, annulation, événements répétés, signature invalide et refus de mode réel ; aucun secret dans le frontend. |
| P2 initial, corrigé dans le lot | `service/TaskService.java:46–77` : certains filtres combinés étaient ignorés. | Requête `findFiltered` cumulant les critères ; périmètre COMMIS imposé indépendamment du filtre utilisateur envoyé. Le volet autorisation relève de P0. | Combinaisons date/statut/utilisateur/catégorie ; aucune fuite hors périmètre COMMIS. Résultats des tests du lot dans le bilan principal. |
| P2 | `service/DashboardService.java:20–27,45–50` : annulations incluses dans le dénominateur ; quatre comptages séparés. | Documenter le calcul attendu, décider du traitement des annulations ; envisager une agrégation unique. | Zéro tâche, toutes terminées, mélange terminé/annulé et cohérence total/sous-totaux. |
| P2 | `entity/Menu.java`, `MenuItem.java`, `DailyMenu.java` : ébauches. | Reporter le développement et les présenter comme perspective. | Documents et démonstration n'annoncent pas ces fonctions comme terminées. |

Les chemins courts ci-dessus sont relatifs à `src/main/java/be/kitchenstaff`, sauf `resources/application.properties` relatif à `src/main`, et `KitchenstaffApplicationTests.java` relatif à `src/test/java/be/kitchenstaff`.

## Contrôles MySQL en lecture seule

Les contrôles déjà observés sont résumés plus haut. Les commandes ci-dessous permettent de les reproduire et de compléter les vérifications avant/après restauration ; elles n'affirment pas que chaque requête du guide a déjà été exécutée. Choisir explicitement le serveur et la base. Conserver les résultats sans afficher de mots de passe ni de hash de comptes réels.

Configurer séparément un chemin de connexion ; `--password` sans valeur demande le mot de passe de manière interactive. Remplacer l'utilisateur fictif ci-dessous par le compte prévu, sans placer son mot de passe dans la commande ni dans le dépôt :

```sh
mysql_config_editor set --login-path=kitchenstaff_tfe --host=127.0.0.1 --port=3306 --user=UTILISATEUR_A_REMPLACER --password
```

Ouvrir une connexion explicitement ciblée, en remplaçant le nom de base :

```sh
mysql --login-path=kitchenstaff_tfe --database=BASE_A_VERIFIER
```

Inventaire et comptages exacts, sans données personnelles :

```sql
SELECT DATABASE() AS selected_schema, VERSION() AS server_version;

SELECT TABLE_NAME, TABLE_TYPE, ENGINE, TABLE_COLLATION
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
ORDER BY TABLE_NAME;

SELECT 'users' AS table_name, COUNT(*) AS exact_count FROM users
UNION ALL SELECT 'categories', COUNT(*) FROM categories
UNION ALL SELECT 'items', COUNT(*) FROM items
UNION ALL SELECT 'tasks', COUNT(*) FROM tasks;

SELECT MIN(task_date) AS first_date, MAX(task_date) AS last_date,
       SUM(task_date = '2026-11-26') AS tasks_on_defense_date
FROM tasks;

SELECT task_date, status, COUNT(*) AS task_count
FROM tasks
GROUP BY task_date, status
ORDER BY task_date, status;
```

Si l'inventaire révèle d'autres tables, les inclure dans les comptages et dans la justification des exceptions. `information_schema.TABLES.TABLE_ROWS` n'est pas utilisé comme preuve de comptage : pour InnoDB, cette valeur peut être estimée.

Structure réellement déployée, contraintes et objets additionnels :

```sql
SHOW CREATE TABLE users;
SHOW CREATE TABLE categories;
SHOW CREATE TABLE items;
SHOW CREATE TABLE tasks;

SELECT TABLE_NAME, CONSTRAINT_NAME, CONSTRAINT_TYPE
FROM information_schema.TABLE_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
ORDER BY TABLE_NAME, CONSTRAINT_TYPE, CONSTRAINT_NAME;

SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
FROM information_schema.KEY_COLUMN_USAGE
WHERE CONSTRAINT_SCHEMA = DATABASE()
  AND REFERENCED_TABLE_NAME IS NOT NULL
ORDER BY TABLE_NAME, COLUMN_NAME;

SELECT TABLE_NAME, CONSTRAINT_NAME, UPDATE_RULE, DELETE_RULE
FROM information_schema.REFERENTIAL_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
ORDER BY TABLE_NAME, CONSTRAINT_NAME;

SELECT TRIGGER_NAME, EVENT_OBJECT_TABLE, EVENT_MANIPULATION
FROM information_schema.TRIGGERS
WHERE TRIGGER_SCHEMA = DATABASE();

SELECT ROUTINE_NAME, ROUTINE_TYPE
FROM information_schema.ROUTINES
WHERE ROUTINE_SCHEMA = DATABASE();

SELECT EVENT_NAME, STATUS
FROM information_schema.EVENTS
WHERE EVENT_SCHEMA = DATABASE();
```

Contrôles d'intégrité ; les quatre premières lignes doivent valoir zéro. Les autres constats sont à comparer aux règles métier retenues avant toute correction :

```sql
SELECT 'items_without_category' AS check_name, COUNT(*) AS anomalies
FROM items i LEFT JOIN categories c ON c.id = i.category_id
WHERE c.id IS NULL
UNION ALL
SELECT 'tasks_without_item', COUNT(*)
FROM tasks t LEFT JOIN items i ON i.id = t.item_id
WHERE i.id IS NULL
UNION ALL
SELECT 'tasks_with_missing_user', COUNT(*)
FROM tasks t LEFT JOIN users u ON u.id = t.user_id
WHERE t.user_id IS NOT NULL AND u.id IS NULL
UNION ALL
SELECT 'nonpositive_quantities', COUNT(*)
FROM tasks WHERE quantity <= 0;

SELECT COUNT(*) AS duplicate_email_groups
FROM (SELECT email FROM users GROUP BY email HAVING COUNT(*) > 1) d;

SELECT COUNT(*) AS duplicate_category_name_groups
FROM (SELECT name FROM categories GROUP BY name HAVING COUNT(*) > 1) d;

SELECT COUNT(*) AS duplicate_item_name_groups
FROM (SELECT name FROM items GROUP BY name HAVING COUNT(*) > 1) d;

SELECT COUNT(*) AS null_quantities FROM tasks WHERE quantity IS NULL;
```

Une absence d'orphelins ne prouve pas l'existence de contraintes : vérifier aussi les résultats `SHOW CREATE TABLE` et `information_schema`.

## Procédure reproductible pour un nouvel export

L'export réalisé est décrit plus haut. Les commandes suivantes servent à reproduire un export après revue ou préparation d'une base de démonstration ; elles ne constituent pas l'historique exact de toutes les commandes exécutées.

1. Préparer une **base dédiée contenant uniquement des données synthétiques** et des mots de passe de démonstration encodés. Ne pas compléter artificiellement la base de travail existante pour atteindre le quota. Documenter le nombre de lignes de chaque table et les exceptions acceptées.
2. Désactiver le seeder et éviter toute évolution de schéma pendant l'export. Vérifier que les tables sont InnoDB : `--single-transaction` ne garantit pas un instantané cohérent de tables non transactionnelles.
3. Définir explicitement la source. Le nom ci-dessous est un exemple de base de démonstration à préparer, pas l'affirmation qu'elle existe.

```sh
kitchenstaff_source_schema='kitchenstaff_tfe_demo'
kitchenstaff_export_dir="$(mktemp -d /private/tmp/kitchenstaff-tfe-export.XXXXXX)"
kitchenstaff_dump_file="$kitchenstaff_export_dir/kitchenstaff.sql"
```

Le dossier unique évite d'écraser un dump précédent. Exécuter l'export et n'utiliser le fichier que si la commande se termine avec le code zéro :

```sh
mysqldump --login-path=kitchenstaff_tfe \
  --single-transaction \
  --no-tablespaces \
  --set-gtid-purged=OFF \
  --default-character-set=utf8mb4 \
  --skip-add-drop-table \
  --triggers \
  --result-file="$kitchenstaff_dump_file" \
  "$kitchenstaff_source_schema"
```

Cette commande exporte la structure, les données et les triggers accessibles, sans demander de suppression préalable des tables. Les contraintes définies dans `CREATE TABLE` font partie de la structure. Elle n'utilise ni `--no-data` ni `--no-create-info`, et n'exporte pas les comptes du serveur MySQL. Ne pas ajouter `--databases` ou `--all-databases` : la restauration doit cibler explicitement une autre base.

Si l'inventaire révèle des routines ou événements, examiner leurs effets avant de refaire l'export avec les options correspondantes `--routines` et/ou `--events`. Des objets avec `DEFINER` peuvent nécessiter des droits supplémentaires ou une adaptation contrôlée sur le serveur de restauration. Ne pas activer d'événement planifié sur une base de validation sans en connaître les actions.

Vérifier que le fichier contient bien structure et données, puis examiner les éventuelles instructions de changement de base ou de suppression. Les recherches suivantes donnent des points de revue, pas une garantie automatique :

```sh
rg -n --only-matching '^CREATE TABLE `[^`]+`|^INSERT INTO `[^`]+`' "$kitchenstaff_dump_file"
rg -n --only-matching '\b(CREATE DATABASE|USE|DROP DATABASE|DROP TABLE|DEFINER)\b' "$kitchenstaff_dump_file"
shasum -a 256 "$kitchenstaff_dump_file"
```

Ces recherches n'affichent que les noms de tables et les mots-clés ciblés, sans le contenu des lignes `INSERT`. L'absence de correspondance renvoie le code 1 avec `rg` ; ce n'est pas à elle seule une erreur du dump. Examiner localement les lignes signalées si nécessaire. Le dump remis doit contenir uniquement les données synthétiques prévues.

## Validation par restauration dans une nouvelle base isolée

1. Utiliser de préférence un serveur de validation distinct. Configurer un autre chemin de connexion, par exemple `kitchenstaff_tfe_restore`, de la même manière que ci-dessus. Vérifier soigneusement son serveur et son port.
2. Choisir un nom de base **jamais utilisé**, différent de la source. La commande de création suivante doit réussir. Elle n'emploie pas `IF NOT EXISTS` : si le nom existe déjà, arrêter et choisir un autre nom. Ne jamais supprimer ou vider une base existante pour ce test.

```sh
mysql --login-path=kitchenstaff_tfe_restore \
  --execute='CREATE DATABASE kitchenstaff_tfe_restore_20261124_01 CHARACTER SET utf8mb4;'
```

3. Après réussite de la création et revue du dump, importer uniquement dans cette nouvelle base. Ne pas ajouter `--force`, qui masquerait des erreurs en poursuivant l'import.

```sh
mysql --login-path=kitchenstaff_tfe_restore \
  --database=kitchenstaff_tfe_restore_20261124_01 \
  < "$kitchenstaff_dump_file"
```

4. En cas d'erreur, conserver le journal, diagnostiquer et choisir une autre base neuve pour le prochain essai. Ne pas qualifier d'achevé un import partiel.
5. Rejouer tous les contrôles en lecture seule dans la base restaurée. Comparer à la source : tables, nombres exacts, contraintes, clés étrangères, indexes via `SHOW CREATE TABLE`, triggers et intégrité. Réactiver `FOREIGN_KEY_CHECKS` ne vérifie pas rétroactivement les lignes importées : les recherches d'orphelins restent nécessaires.
6. Pointer une instance de validation du backend vers la nouvelle base avec **seeder désactivé** et `spring.jpa.hibernate.ddl-auto=validate`. Le réglage actuel `update` peut modifier le schéma et ne convient pas comme preuve d'une restauration fidèle. Fournir les identifiants par configuration externe sans les committer.
7. Vérifier sur cette instance les scénarios ADMIN, CHEF, COMMIS, la date de démonstration et le tableau de bord. Les actions de création/modification de validation doivent rester dans cette nouvelle base.
8. Conserver le dump, son empreinte SHA-256, les versions clients/serveur, la date de vérification, les comptages, la justification des exceptions et le résultat de restauration. Ces éléments constituent la preuve à joindre au TFE.

Le contrôle réel confirme quatre tables InnoDB, les relations attendues, zéro référence orpheline et les volumes 120/7/100/232 pour utilisateurs/catégories/préparations/tâches. Le dump local est produit. **La revue des données avant remise, la justification des sept catégories et la restauration complète dans une nouvelle base restent à valider.**
