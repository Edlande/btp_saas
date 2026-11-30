# 05 — Backlog MVP & Plan d'Exécution Orchestré

> Ce document découpe le MVP en **6 phases séquentielles et parallélisables** avec affectation exacte aux sous-agents orchestrés par `orchestrator`.

---

## 1. Traçabilité Exigences → Services → Sous-agents

| Lot | Exigences Cahier des Charges | Service(s) / App | Sous-agent propriétaire |
| :--- | :--- | :--- | :--- |
| **Contrats & Infra** | §6.1–6.7 (OpenAPI, Event Schemas, Docker, Gateway, CI) | `contracts/`, `infra/` | `architect-contracts`, `devops-infra` |
| **Identité & Abonnements** | F-01, F-80, F-81, RG-42, RG-43 | `services/identity-service` | `backend-core` |
| **Projets, Jalons, Géo & Budget** | F-02, F-03, F-10..F-13, F-40, F-41, RG-01..RG-06, RG-30..RG-32, RG-40, RG-41 | `services/projects-service` | `backend-core` |
| **Journal Terrain, Sync & GPS** | F-20..F-23, RG-10..RG-14, Geofencing Haversine | `services/journal-service` | `backend-field-geo` |
| **Médias & Preuves SHA-256** | F-20, F-21, RG-11, RG-12, §6.6 Médias | `services/media-service` | `backend-field-geo` |
| **Zone d'Échange / Chat Temps Réel** | F-32 (avancé au MVP), WebSockets, Fils contextuels, Offline Chat | `services/chat-service` | `backend-realtime-comms` |
| **Documents & Rapports PDF** | F-50, F-51, RG-50, RG-51 | `services/documents-service` | `backend-realtime-comms` |
| **Notifications WhatsApp/SMS** | F-31, RG-20..RG-23, Escalade Chat hors ligne | `services/notifications-service` | `backend-realtime-comms` |
| **Application PWA Terrain & Client** | F-30, Mobile-first, IndexedDB Offline, Caméra+GPS, Carte Leaflet, UI Chat | `apps/pwa` | `frontend-pwa` |
| **Qualité, Contrats & Sécurité** | §6.6, §6.7, §14 Critères d'acceptation | `tests/` + revue transverse | `qa-security` |

---

## 2. Plan d'exécution par phases (Orchestration sans collision)

### Phase 0A — Design System & Maquettes Cliquables (Priorité UI/UX)
- **`ui-ux-designer`** :
  - Consulte les bonnes pratiques officielles (WCAG 2.2, Material Design 3, Tailwind CSS v4).
  - Produit `design/DESIGN-SYSTEM.md`, `design/tokens.json`, `design/UX-FLOWS.md` et la maquette interactive `design/mockups/index.html`.
- **Gate de sortie** : Validation visuelle et ergonomique par l'utilisateur avant tout codage dans `apps/pwa/`.

### Phase 0B — Socle, Contrats & Infrastructure (Prérequis Backend)
- **`architect-contracts`** :
  - Génère les spécifications OpenAPI 3.1 dans `contracts/openapi/*.yaml` pour les 7 services.
  - Génère les JSON Schemas d'événements dans `contracts/events/*.json`.
  - Crée le socle partagé TypeScript (`packages/btp-shared/` : Outbox, Idempotency, Problem+JSON, TenantScope Prisma, CorrelationId, schémas Zod).
- **`devops-infra`** (en parallèle) :
  - Configure `infra/docker-compose.yml` (Traefik, PostgreSQL init multi-bases, RabbitMQ + DLQ, Redis, MinIO, Gotenberg PDF).
  - Met en place les pipelines CI (`lint`, `unit`, `contract-tests`, `docker-build`).
- **Gate de sortie** : `docker compose up` sain + validation schémas OpenAPI/Events par `qa-security`.

### Phase 1 — Noyau Métier (`identity-service` + `projects-service`)
- **`backend-core`** :
  - Implémente `identity-service` (OTP, JWT RS256/JWKS, organisations, abonnements, audit).
  - Implémente `projects-service` (projets avec coordonnées GPS + geofence, modèles de jalons, calcul pondéré RG-02, validation/contestation RG-05/RG-06, budget/dépenses RG-30/RG-32, invitations et événements `MemberGranted`/`MemberRevoked`).
- **`qa-security`** : Vérifie l'isolation `organization_id`, les tests RG-01..RG-06 et RG-30..RG-32.

### Phase 2 — Terrain, Preuves GPS & Médias (Parallèle avec Phase 3)
- **`backend-field-geo`** :
  - Implémente `media-service` (sessions d'upload S3 signées, vérification SHA-256, compression/miniatures asynchrones, URLs 15 min).
  - Implémente `journal-service` (entrées versionnées RG-13, `/journal/sync` offline idempotent, calcul distance Haversine, badges `verified_on_site` / `outside_geofence` / `gallery_import`, endpoint GeoJSON `/journal/map`).

### Phase 3 — Zone d'Échange (Chat), Notifications & Rapports PDF (Parallèle avec Phase 2)
- **`backend-realtime-comms`** :
  - Implémente `chat-service` (Socket.IO / Fastify WS + Redis Adapter, canal `#general` auto sur `ProjectCreated`, fils contextuels jalon/incident/photo, mentions `@`, sync offline, révocation WS < 10 s sur `MemberRevoked`).
  - Implémente `notifications-service` (WhatsApp Business API + fallback SMS + Email, heures calmes 21h–7h Abidjan, résumé 18h, escalade chat hors ligne > 5 min, déduplication RG-23).
  - Implémente `documents-service` (documents versionnés, génération PDF Gotenberg depuis instantané figé RG-50, partage signé immuable RG-51).

### Phase 4 — Application PWA Mobile-First (`apps/pwa`)
- **`frontend-pwa`** :
  - Parcours Auth OTP (< 2 min) & sélecteur d'organisation/projet.
  - **Mode Terrain** : prise photo/vidéo 2 gestes, capture GPS verrouillée, compression client < 1,5 Mo, file IndexedDB (`Dexie.js`) avec indicateur de synchro.
  - **Carte interactive Leaflet** : placement chantier + geofence, carte des preuves photo géolocalisées, vue multi-chantiers.
  - **Zone d'échange Chat** : interface temps réel WebSocket, fils contextuels par jalon/incident/photo, mentions `@`, brouillons hors ligne.
  - **Espace Propriétaire / Diaspora** : tableau de bord < 3 s, avancement par jalon, validation/contestation en 1 clic, budget, téléchargement/partage rapport PDF.

### Phase 5 — Durcissement, Tests Bout-en-Bout & Pilote
- **`qa-security`** :
  - Exécute les tests E2E des 7 critères d'acceptation du MVP (§14 du cahier des charges) + critères Chat & Géolocalisation.
  - Exécute tests de charge `k6` (objectif p95 tableau de bord < 800 ms).
  - Audit sécurité (OWASP API Top 10, fuite cross-tenant, falsification GPS, révocation accès).
- **`devops-infra`** :
  - Déploiement préproduction + sauvegardes chiffrées + dashboards Grafana/Sentry/alertes DLQ.

---

## 3. Critères d'acceptation finaux (MVP étendu Chat & Géo)

1. Un professionnel crée un projet géolocalisé à partir d'un modèle et invite un propriétaire en **< 10 minutes**.
2. Une journée entière de saisie terrain + messages chat hors connexion se synchronise **sans aucune perte ni doublon**.
3. Chaque photo prise dans l'app conserve date, heure, GPS et empreinte SHA-256 non modifiables, avec statut geofence calculé automatiquement.
4. Les participants échangent en **temps réel** dans le chat du chantier et par fils contextuels (jalon/incident/photo) ; un membre révoqué perd son accès WebSocket et médias en **< 10 secondes**.
5. Le propriétaire reçoit une notification WhatsApp (ou SMS en fallback) à chaque jalon terminé, incident grave ou mention chat hors ligne.
6. Un rapport PDF mensuel figé est généré et partageable en **< 2 minutes**.
7. Zéro fuite de données entre organisations ou projets (vérifié par suite de tests automatisés).
