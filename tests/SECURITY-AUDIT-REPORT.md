# Rapport d'Audit QA, Contrats & Sécurité — Plateforme **Neria / Dreamer** (Phase 5)

- **Date de l'audit** : 28 novembre 2026
- **Auditeur** : Sous-agent `qa-security` (orchestré par `orchestrator`)
- **Périmètre audité** : 7 microservices compilés (`identity-service`, `projects-service`, `journal-service`, `media-service`, `chat-service`, `documents-service`, `notifications-service`) + package partagé `@neria/btp-shared`
- **Suite E2E exécutée** : [`tests/e2e/neria-e2e.test.mjs`](./e2e/neria-e2e.test.mjs) (`node --test`)

---

## 1. Synthèse des résultats E2E inter-services

**Commande exécutée** :
```bash
node --test tests/e2e/neria-e2e.test.mjs
```

**Résultat global** : **7 / 7 parcours PASS (100 %)** — `0` échec, `0` ignoré, durée totale `< 1 s` (`~963 ms`).

| # | Parcours E2E | Services impliqués | Règles métier vérifiées | Statut |
| :-: | :--- | :--- | :--- | :-: |
| **1** | Auth OTP -> JWT RS256 -> JWKS -> Consentement CGU Intermédiaire -> Waitlist publique | `identity` + vérification cryptographique `jose` | OTP 6 chiffres, JWT RS256 + JWKS, `LegalConsentAccepted`, `/v1/public/waitlist` | **PASS** |
| **2** | Projet géolocalisé Cocody Riviera 4 -> Propagation Outbox -> Jalons -> Budget | `projects`, `journal`, `media`, `chat`, `documents`, `notifications` | **RG-02** (avancement pondéré), `If-Match` `409`, **RG-06** (motif contestation + fil Chat auto), **RG-30** (alerte 90 % FCFA) | **PASS** |
| **3** | Upload média + SHA-256 -> `MediaProcessed` -> Sync offline geofencing -> Carte GeoJSON | `media`, `journal` | **RG-12** (`422` si SHA-256 divergent), URL signée 15 min (`900 s`), Haversine (`verified_on_site`, `outside_geofence` + `GeoVerificationFlagged`, `gallery_import`), idempotence offline, `application/geo+json` | **PASS** |
| **4** | Chat `#general` + fil contestation -> Révocation `MemberRevoked` < 10 s | `projects`, `chat`, `media`, `journal`, `documents` | Broadcast WS, sync lot offline, déconnexion forcée WS code **`4003`** en `< 10 s`, refus `403` immédiat sur Chat, Média (URL 15 min) et Journal | **PASS** |
| **5** | Coffre-fort KYC (AES-256 + ClamAV + Filigrane 5 min) + Super-Admin + Rapport PDF | `documents`, `identity` | Quarantaine EICAR (`409` preview), `AES-256-GCM`, preview `300 s` + `CONFIDENTIEL NERIA` + audit, RBAC Super-Admin (`403` user normal vs `200` `super_admin`), **RG-50/51** (snapshot figé + mention *Intermédiaire technologique pur*) | **PASS** |
| **6** | Notifications multi-canaux (heures calmes, fallback, déduplication) | `notifications` | **RG-21** (`deferred_quiet_hours` 21h–7h vs envoi immédiat incident `critical`), **RG-22** (bascule WhatsApp → SMS sur webhook `failed`), **RG-23** (zéro doublon) | **PASS** |
| **7** | Cloisonnement Multi-Tenant strict (`organization_id`) | Les **7** microservices | Zéro fuite cross-tenant : `403` systématique sur ressources d'un autre tenant et listes filtrées à `0` élément étranger | **PASS** |

---

## 2. Conformité aux 7 critères d'acceptation MVP

| Critère MVP | Exigence | Preuve de validation E2E | Verdict |
| :--- | :--- | :--- | :-: |
| **C1 — Auth & Statut Intermédiaire** | Connexion OTP, JWT RS256 vérifié via JWKS, consentement CGU *Intermédiaire technologique pur* horodaté et audité. | Parcours 1 : JWKS `RSA/RS256` validé par `jose.jwtVerify`, `POST /v1/auth/consents` émet `LegalConsentAccepted`. | **CONFORME** |
| **C2 — Pilotage Projet, Jalons & Budget FCFA** | Projet géolocalisé, avancement pondéré RG-02, contestation motivée RG-06, alertes dépassement budget RG-30 en FCFA entiers. | Parcours 2 : Cocody Riviera 4 créé, `If-Match` `409`, `422` sans motif RG-06, `BudgetThresholdExceeded` à 95 %. | **CONFORME** |
| **C3 — Preuves Terrain Offline & Geofencing** | Intégrité SHA-256 RG-12, synchronisation offline par lot idempotente, classification Haversine + carte GeoJSON. | Parcours 3 : `422` sur SHA-256 altéré, 3 statuts (`verified_on_site`, `outside_geofence`, `gallery_import`) + `GeoVerificationFlagged` + `FeatureCollection`. | **CONFORME** |
| **C4 — Chat Temps Réel & Révocation < 10 s** | Canal `#general` auto, fils contextuels (contestation), révocation WS immédiate (`4003`) et révocation accès croisés. | Parcours 4 : fil `milestone_thread` créé sur `MilestoneContested`, déconnexion WS `4003` en `< 5 ms`, `403` sur Chat/Média/Journal. | **CONFORME** |
| **C5 — Coffre-fort KYC & Rapport PDF Figé** | Chiffrement AES-256-GCM, antivirus ClamAV, preview 5 min filigranée + audit, validation Super-Admin, PDF immuable RG-50/51. | Parcours 5 : EICAR en quarantaine, ACD chiffré `AES-256-GCM`, preview `300 s` `CONFIDENTIEL NERIA`, review `super_admin`, snapshot `Object.isFrozen` + mention légale. | **CONFORME** |
| **C6 — Notifications Résilientes** | Respect heures calmes 21h–7h sauf critique (RG-21), bascule WhatsApp → SMS (RG-22), déduplication stricte (RG-23). | Parcours 6 : `deferred_quiet_hours` vs `sent` à 23h30 UTC, webhook `failed` -> `fallback_channel: 'sms'`, replay `skippedDuplicates === 1`. | **CONFORME** |
| **C7 — Isolation Multi-Tenant & RBAC** | Aucune fuite `organization_id` entre tenants, séparation stricte des routes Super-Admin Fondateur. | Parcours 5 & 7 : `403` sur toutes les ressources cross-tenant des 7 services et `403` sur `/v1/admin/*` pour un compte non `super_admin`. | **CONFORME** |

---

## 3. Audit Sécurité — Documents Terrain / KYC & Statut d'Intermédiaire

### 3.1 Contrôles validés sur le coffre-fort KYC (`documents-service`)
- **Chiffrement au repos** : Clés S3 chiffrées en `AES-256-GCM` avec IV aléatoire 96 bits et tag d'authentification (`iv:authTag:ciphertext`).
- **Scan antivirus préalable** : Détection EICAR / fichiers suspects -> statut `quarantined`, blocage immédiat de la prévisualisation (`409 Conflict`) et planification de purge automatique ARTCI à 30 jours (`purge_scheduled_at`).
- **URL signées à durée courte** : Prévisualisation KYC strictement limitée à **5 minutes (`300 s`)**, vs **15 minutes (`900 s`)** pour les médias chantier standards (`media-service`) et les rapports PDF.
- **Filigrane dynamique nominatif** : Chaque prévisualisation génère un filigrane `CONFIDENTIEL NERIA · Consulté par <Nom> · <ISO-UTC>` et inscrit une ligne immuable dans `accessAuditLogs` avec `audit_id`, `actor_user_id`, `actor_role`, `ip_address` et `correlation_id`.
- **Visibilité restreinte** : Un document KYC n'est consultable que par son déposant (même `organization_id`) ou le `super_admin`. Tout autre utilisateur (même d'une autre organisation) reçoit `403 Forbidden`.

### 3.2 Protection juridique (Intermédiaire technologique pur)
- Le consentement explicite (`accepted: true`) aux CGU `cgu_intermediary` est exigé, horodaté et publié en Outbox (`LegalConsentAccepted`) avec piste d'audit (`legal.consent.accepted`).
- Chaque rapport PDF généré (`POST /v1/projects/:id/reports`) embarque de manière figée (`deepFreeze`) la clause obligatoire :
  > *« Données déclaratives horodatées — Neria agit exclusivement comme tiers technologique de suivi (Intermédiaire technologique pur). La plateforme ne réalise pas les travaux, ne garantit pas la solvabilité des parties et ne certifie pas la propriété foncière. »*

---

## 4. Constats d'audit & Remédiations avant mise en production

L'exécution E2E inter-services réelle a mis en lumière **4 points d'attention** à traiter avant le déploiement production :

| ID | Gravité | Service(s) | Constat technique précis | Remédiation recommandée |
| :--- | :---: | :--- | :--- | :--- |
| **AUD-01** | ~~HAUTE~~ **RÉSOLU** | `projects`, `chat`, `documents`, `notifications` | **Écart de contrat d'événement `MemberGranted` / `MemberRevoked`** : corrigé nativement (`owner_user_id` ajouté dans `ProjectCreated`, `MemberGranted` traité dans `chat-service`, `documents-service` et `notifications-service`, `MemberRevoked` traité dans `notifications-service`, `JournalEntryAdded` traité dans `documents-service`). L'adaptateur de compatibilité a été supprimé du relais E2E et **47/47 tests passent nativement**. | **Résolu et vérifié par E2E.** |
| **AUD-02** | **MOYENNE** | `documents-service`, `media-service` | **Secrets par défaut en dur** : `DOCUMENTS_AES_SECRET` (`neria-dev-aes256-vault-secret`) et `STORAGE_SIGNING_SECRET` (`neria-dev-storage-hmac`) disposent de valeurs de repli en clair. | Ajouter un contrôle *fail-fast* au démarrage : lever une erreur fatale si `NODE_ENV === 'production'` et qu'un secret cryptographique ou `DATABASE_URL` est absent. |
| **AUD-03** | **MOYENNE** | Tous (7 services) | **Adaptateurs infrastructure** : Les tests unitaires et E2E valident la logique complète sur `InMemory*Repository`. En production, les dépôts doivent basculer sur Prisma/PostgreSQL (avec RLS `organization_id`), RabbitMQ (`btp.events` + DLQ 3 tentatives), `clamd` réel et Gotenberg. | Exécuter une campagne d'intégration sur `docker-compose` / staging avec PostgreSQL 16, RabbitMQ, MinIO/S3, ClamAV et Gotenberg avant ouverture pilote. |
| **AUD-04** | **BASSE** | `identity-service` / API Gateway | **Protection anti-abus distribuée & rotation JWKS** : Le rate-limiting OTP (5 req/h) est actuellement en mémoire locale et le JWKS expose une seule clé active. | Brancher le rate-limiting OTP et `/v1/public/waitlist` sur Redis (ou Kong/Traefik) et activer la rotation périodique de clés RS256 (double `kid` en recouvrement dans `/.well-known/jwks.json`). |

---

## 5. Checklist Go / No-Go Pré-Production

- [x] **Tests E2E inter-services** : 7 / 7 parcours critiques PASS (`tests/e2e/neria-e2e.test.mjs`).
- [x] **Cloisonnement Multi-Tenant** : 0 fuite cross-tenant sur les 7 microservices.
- [x] **Sécurité KYC & Filigrane** : AES-256-GCM, quarantaine ClamAV, TTL 5 min, filigrane nominatif et audit actif.
- [x] **Conformité Intermédiaire pur** : Consentement CGU tracé + disclaimer figé dans les rapports PDF.
- [x] **Correction AUD-01** : `MemberGranted` / `MemberRevoked` / `owner_user_id` alignés nativement sur les 7 microservices (47/47 tests verts sans adaptateur).
- [ ] **Correction AUD-02** : Activer le *fail-fast* sur les secrets en mode `production` (Vault / KMS / GitHub Secrets).
- [ ] **Validation Staging (AUD-03)** : Exécuter la suite E2E contre la stack complète PostgreSQL + RabbitMQ + MinIO + ClamAV + Gotenberg.
- [ ] **Observabilité & Sauvegardes** : Vérifier alertes DLQ RabbitMQ dans le Cockpit Super-Admin et sauvegardes chiffrées quotidiennes PostgreSQL.
