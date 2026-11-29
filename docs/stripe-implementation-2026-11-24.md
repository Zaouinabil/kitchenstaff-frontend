# Kitchenstaff Pro — lot Stripe test du 24 novembre 2026

Le parcours est implémenté avec le SDK Stripe officiel, le mode subscription et un prix serveur de **19,90 EUR HTVA par mois et par établissement**. Le frontend ne transmet ni prix ni propriétaire. L'abonnement n'est confirmé actif qu'après webhook signé et relecture de son statut courant chez Stripe.

**Le code et la persistance ont été testés. Aucun paiement sur un compte Stripe externe n'a encore été exécuté : aucune clé Stripe ni secret de webhook n'était configuré dans l'environnement.** Les scénarios réseau automatisés emploient des réponses Stripe simulées. Cette limite a été annoncée avant l'implémentation et reste à lever avec la configuration manuelle.

## Préservation et commits locaux

Les corrections précédentes ont été relues et revalidées : 52 tests backend, 24 tests frontend et builds réussis avant l'ajout Stripe. Les fichiers dashboard et leurs traductions sont maintenant suivis. Deux commits locaux ont été créés, sans push :

| Dépôt | Commit de sauvegarde |
| --- | --- |
| Backend | `ebe0001` — `fix(backend): enforce task security and isolate credentials and tests` |
| Frontend | `5c3063b` — `fix(frontend): stabilize task contracts and preserve dashboard work` |

Le nouveau lot Stripe reste disponible dans les diffs locaux pour revue ; aucun commit Stripe ni push n'a été effectué. `.local/`, `.env` et `.env.*` sont exclus dans les deux dépôts. Les exports SQL sont également ignorés côté frontend ; les scripts SQL du backend sont uniquement des migrations/contrôles, sans données privées. L'ancien dump privé reste une sauvegarde du schéma antérieur à Stripe, inchangée.

## Fonctionnement livré

1. Un ADMIN actif crée son établissement. Le propriétaire provient de l'identité authentifiée, jamais d'un identifiant envoyé par le navigateur.
2. Le serveur réserve une tentative persistante puis crée Checkout en mode abonnement avec le prix, la devise, la quantité et les URLs qu'il impose.
3. Angular redirige vers `https://checkout.stripe.com`. Kitchenstaff ne collecte aucune donnée bancaire et ne reçoit aucune clé Stripe côté navigateur.
4. Le retour succès affiche une attente et interroge le statut backend. L'URL ne modifie pas l'abonnement. L'annulation de Checkout ne résilie pas un abonnement existant.
5. Le webhook vérifie le corps brut et sa signature, refuse les événements live, relit l'abonnement Stripe courant et met à jour MySQL. L'événement est enregistré dans la même transaction.
6. Une notification répétée est dédupliquée. Une tentative réseau incertaine conserve sa clé d'idempotence et ne crée pas arbitrairement un deuxième abonnement. Une session ouverte peut être reprise.

Les écrans Pro et retours sont traduits en FR, EN et NL. Les routes `/tasks`, `/pro`, `/billing/success`, `/billing/cancel` sont fonctionnelles dans Angular. Le login, les tâches et les corrections de rôles sont préservés ; les fichiers du dashboard sont conservés, son activation reste hors de ce lot.

## Nouvelles tables et relations

| Table | Données minimales et contraintes |
| --- | --- |
| `establishments` | Nom, date de création, `owner_user_id` unique et FK vers `users`. Un établissement par ADMIN dans cette version. |
| `billing_subscriptions` | Une ligne par établissement ; FK unique `establishment_id`, statut, références Stripe, tentative Checkout, date et indicateur de résiliation en fin de période. Références de session et d'abonnement uniques. |
| `stripe_webhook_events` | Identifiant Stripe en PK, type, date de traitement et FK établissement. Aucun payload brut ni donnée bancaire. |

Le script comporte uniquement trois `CREATE TABLE`, sans modification des quatre tables existantes. Les références Stripe ont une collation sensible à la casse. Aucun lien de facturation ne migre ou ne réattribue les tâches existantes : cette version isole la facturation par propriétaire, pas l'ensemble des données cuisine par établissement.

La migration a d'abord été exécutée dans une base MySQL de test neuve, puis validée avec Hibernate `ddl-auto=validate`. Elle a ensuite été appliquée une seule fois à `kitchenstaff_db` :

| Table | Avant | Après migration |
| --- | ---: | ---: |
| users | 120 | 120 |
| items | 100 | 100 |
| tasks | 232 | 232 |
| categories | 7 | 7 |
| establishments | absente | 0 |
| billing_subscriptions | absente | 0 |
| stripe_webhook_events | absente | 0 |

Aucune donnée existante n'a été modifiée ou supprimée. Aucun abonnement simulé n'a été inséré dans la base de démonstration réelle. La base isolée `kitchenstaff_billing_test_20261124_5af94008` reste distincte ; les fixtures de facturation y ont été nettoyées par les tests. Ne pas relancer la migration dans `kitchenstaff_db` : ses trois tables existent désormais.

## Résultats réellement obtenus

| Vérification | Résultat et portée |
| --- | --- |
| Backend Java 21, `mvn verify` | **97 tests réussis**, zéro échec/erreur ; compilation et packaging réussis dans la copie isolée, puis sources copiées et comparées avec le dépôt backend. |
| Facturation sur MySQL 9.6 | **19 tests réussis** sur une base neuve, migration explicite, `ddl-auto=validate`. Persistance, statuts, déduplication, transactions et concurrence réellement exécutés sur MySQL ; réseau Stripe simulé. |
| Angular | **40 tests réussis** dans 7 fichiers. |
| Build Angular | `CI=true npm run build` réussi, bundle principal 422,29 kB. Seul avertissement : CSS tâches préexistant au-dessus du seuil d'avertissement, sous le seuil bloquant. |
| Hygiène | Diff sans erreurs d'espacement ; aucune clé réelle ajoutée ; exclusions Git vérifiées ; aucun push. |

Les tests backend incluent : ADMIN/CHEF/COMMIS et absence de JWT ; ADMIN désactivé ; établissement d'un autre propriétaire ; prix serveur via le véritable sérialiseur SDK ; clés live refusées ; objets live refusés ; signature HMAC valide/invalide, corps altéré et signature trop ancienne ; reprises Checkout et refus des doublons ; événements rejoués et concurrents ; événements désordonnés ; absence de confirmation sans webhook ; échec réseau avec rollback et réessai.

Les tests Angular incluent : création d'établissement et Checkout sans montant dans le POST ; URL de retour falsifiée ; confirmation backend ; annulation sans mutation ; statut sans configuration ; rôles interdits ; session expirée ; redirection vers un domaine inattendu ; traduction des messages ; abonnement non terminal empêchant une seconde souscription.

| Scénario demandé | Automatisé | Recette Stripe externe |
| --- | --- | --- |
| Paiement accepté | État actif et persistance après webhook vérifiés avec Stripe simulé | **À effectuer** avec la carte de test Stripe |
| Annulation | Retour sans activation ni mutation vérifié côté Angular | **À effectuer** depuis Checkout |
| Refus | État incomplet et reprise vérifiés ; aucun faux succès | **À effectuer** avec la carte de refus Stripe |
| Signature invalide | Vérification cryptographique réelle réussie | Commande HTTP fournie dans le guide |
| Événement répété | Déduplication et concurrence vérifiées sur H2 et MySQL | Renvoi CLI à effectuer après un vrai événement test |
| Utilisateur non autorisé | Refus 401/403 et absence de création vérifiés | Vérification navigateur/Postman conseillée pour la défense |
| Statut MySQL | Mise à jour et lecture vérifiées sur MySQL isolé | Statut du véritable abonnement Stripe à constater après configuration |

Une confirmation positive automatisée ne constitue pas un reçu de paiement Stripe. Il reste nécessaire de conserver une preuve de la recette du compte test qui sera utilisé devant le jury.

## Fichiers du lot

Chemins Java ci-dessous relatifs au backend `/Users/nabilzaoui/Downloads/Projet Intelij/Kitchenstaff`.

Créés dans `src/main/java/be/kitchenstaff/billing/` :

- `BillingController.java`, `BillingService.java`, `BillingStatus.java`.
- `Establishment.java`, `EstablishmentRepository.java`, `EstablishmentView.java`.
- `BillingSubscription.java`, `BillingSubscriptionRepository.java`.
- `StripeGateway.java`, `StripeProperties.java`.
- `CheckoutSnapshot.java`, `SubscriptionSnapshot.java`, `StripeEventSnapshot.java`.
- `StripeWebhookController.java`, `StripeWebhookService.java`, `StripeWebhookEvent.java`, `StripeWebhookEventRepository.java`.

Autres fichiers backend créés :

- `src/test/java/be/kitchenstaff/billing/BillingIntegrationTests.java`.
- `src/test/java/be/kitchenstaff/billing/StripeGatewayTests.java`.
- `docs/stripe-test-setup.md`.
- `docs/sql/001-billing-test.sql`, `docs/sql/002-billing-verification.sql`.
- `docs/mysql-billing-validation-result.txt`.

Fichiers backend modifiés :

- `pom.xml` : SDK officiel Stripe 34.1.0 et accès direct au parseur Gson déjà utilisé par le SDK.
- `src/main/resources/application.properties` : variables Stripe, désactivé par défaut.
- `src/main/java/be/kitchenstaff/config/SecurityConfig.java` : facturation ADMIN ; seul POST webhook public, signature contrôlée ensuite.
- `src/main/java/be/kitchenstaff/repository/UserRepository.java` : verrou propriétaire lors de la création/réservation.
- `src/main/java/be/kitchenstaff/exception/GlobalExceptionHandler.java` : conservation des statuts HTTP métier de facturation.
- `src/test/java/be/kitchenstaff/security/SecurityAuthorizationTests.java` : matrice des nouveaux endpoints.

Fichiers frontend créés :

- `src/app/services/billing.ts`.
- `src/app/i18n/billing.translations.ts`.
- `src/app/pages/billing/billing.ts`, `billing.html`, `billing.css`, `billing.spec.ts`.
- `docs/stripe-implementation-2026-11-24.md` — ce bilan.

Fichiers frontend modifiés :

- `src/app/app.ts`, `app.html`, `app.css`, `app.spec.ts`.
- `src/app/app.config.ts`, `app.routes.ts`.
- `src/app/i18n/translations.ts`.

Le `.gitignore` frontend a été renforcé dans le commit de sauvegarde. Aucun menu/buffet développé, aucune fonctionnalité cuisine supprimée.

## Configuration manuelle et démonstration

Le guide backend `docs/stripe-test-setup.md` fournit les commandes exactes pour :

1. Choisir le sandbox Stripe et récupérer sa clé secrète de test.
2. Installer/connecter Stripe CLI et lancer le transfert des sept types d'événements vers `/api/v1/stripe/webhook`.
3. Fournir `STRIPE_ENABLED=true`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `APP_PUBLIC_URL=http://localhost:4200` et `SPRING_JPA_HIBERNATE_DDL_AUTO=validate` ; conserver la configuration MySQL/JWT privée existante.
4. Lancer le backend avec Java 21, Angular et le listener ; se connecter ADMIN puis ouvrir `/pro`.
5. Exécuter les cartes publiques de succès/refus de Stripe dans Checkout, l'annulation, la répétition d'événement et les contrôles SQL en lecture seule.

Sur cette machine, la migration est déjà appliquée. Ne configurer aucune clé live. Aucun identifiant de prix manuel ni clé publique Angular n'est nécessaire. Le prix et le produit sont créés côté serveur. Un fichier `.env` n'est pas chargé automatiquement ; le guide montre une saisie interactive des secrets sans les inscrire littéralement dans l'historique.

Scénario jury de deux minutes : **20 s** pour montrer prix, établissement et mode test ; **25 s** pour ouvrir Checkout et expliquer le prix serveur ; **30 s** pour payer avec la carte de simulation ; **25 s** pour montrer le statut confirmé et la requête MySQL ; **20 s** pour basculer EN/NL et montrer une preuve préparée de refus COMMIS ou de déduplication. Garder les secrets hors des fenêtres partagées. Si le webhook tarde, annoncer l'attente plutôt qu'un succès.

## Limites restantes et commits proposés

- La recette sur le véritable compte Stripe test n'est pas faite sans configuration ; aucun paiement réel n'est permis par ce code.
- Un établissement par ADMIN, sans transfert de propriété ; pas de portail client, remboursement ou résiliation Angular. Une résiliation de démonstration se fait dans Stripe test puis est reçue par webhook.
- La TVA n'est pas calculée automatiquement. Le prix est défini HTVA ; cette démonstration n'est pas une mise en service commerciale.
- Les fonctionnalités cuisine ne sont pas bloquées selon l'abonnement, pour préserver le projet existant.
- Les webhooks sont traités synchroniquement avec timeouts et reprise idempotente ; une file asynchrone serait une évolution ultérieure.
- Le dump antérieur à Stripe ne contient pas les nouvelles tables. Après recette, produire un nouveau dump, justifier les faibles volumes des tables de facturation et valider sa restauration ; ne pas inventer des paiements pour remplir un quota.
- Le back-office administratif complet et l'activation du dashboard séparé restent hors de ce lot.
- Les exclusions protègent les nouveaux fichiers privés ; elles n'effacent pas d'anciens secrets de l'historique Git. Aucun historique ni mot de passe MySQL existant n'a été réécrit pendant ce lot ; le renouvellement des secrets anciennement exposés reste à traiter.

Messages proposés pour les deux diffs validés :

```text
feat(billing): add test-only Stripe subscriptions with verified webhooks
feat(frontend): add multilingual Kitchenstaff Pro checkout flow
```

Aucun push automatique n'a été effectué.
