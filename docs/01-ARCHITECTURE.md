# 01 — Architecture Technique — Plateforme SaaS BTP

> **Projet** : Plateforme SaaS de suivi de chantiers BTP (Côte d'Ivoire & Diaspora) — Kaspy Corporation  
> **Version** : 1.2 (Intégration du Cahier des charges v1.1 + Chat temps réel + Géolocalisation avancée)  
> **Date** : 28 novembre 2026

---

## 1. Principes directeurs

Cette architecture met en œuvre les exigences du [Cahier des charges](file:///c:/Users/KASPYDEVOPS/.gemini/projets/saas-btp/docs/Cahier%20des%20charges%20%E2%80%93%20Plateforme%20SaaS%20de%20suivi%20de%20chantiers%20BTP.md) en y intégrant dès le MVP la **zone d'échange (Chat temps réel contextuel)** et la **géolocalisation avancée avec géorepérage (geofencing)**.

1. **Un service = un domaine métier = sa propre base PostgreSQL.** Aucune table partagée, aucun accès direct à la base d'un autre service.
2. **Asynchrone par défaut.** Tous les faits métier circulent via **RabbitMQ** avec le pattern **Transactional Outbox** et des consommateurs **idempotents**.
3. **Contrats d'abord (Contract-First).** Chaque API REST (`/v1`) et chaque événement RabbitMQ est spécifié dans `contracts/` avant l'implémentation.
4. **Offline-First & Mobile-First.** La PWA fonctionne sans réseau sur téléphone d'entrée de gamme (IndexedDB, file de synchronisation, compression d'images < 1,5 Mo, reprise d'upload).
5. **Cloisonnement multi-tenant strict.** Chaque entité porte un `organization_id` filtré automatiquement par un scope global, complété par des droits fins par projet (`project_members`).
6. **Garde-fous anti-monolithe distribué** :
   - Maximum **1 appel synchrone** entre deux services pour servir une requête utilisateur (timeout ≤ 2 s, circuit breaker, fallback).
   - Règle de propriété unique documentée dans [03-MODELE-DE-DONNEES.md](file:///c:/Users/KASPYDEVOPS/.gemini/projets/saas-btp/docs/03-MODELE-DE-DONNEES.md).
   - Déploiement indépendant par service.

---

## 2. Vue d'ensemble (1 Passerelle + 7 Microservices + PWA)

L'ajout du **Service Messagerie (`chat-service`)** dès le MVP respecte les critères de scission de la section 6.8 du cahier des charges : profil de charge radicalement différent (connexions WebSockets persistantes, haute fréquence d'écriture) et rythme d'évolution propre.

```mermaid
flowchart TB
    subgraph Clients["Clients (Mobile-First & Web)"]
        PWA["PWA Terrain & Propriétaire<br/>(Vue/React + IndexedDB + Leaflet + WebSocket)"]
    end

    subgraph Edge["Passerelle d'API (Traefik / Kong)"]
        GW["API Gateway<br/>JWT RS256 (JWKS) · Rate Limit · X-Correlation-Id · Routage /v1 & /ws"]
    end

    subgraph Services["7 Microservices Métier (Node.js 22 LTS / TypeScript — NestJS + Fastify)"]
        ID["1. identity-service<br/>OTP, JWT/JWKS, Orgs, Abonnements"]
        PRJ["2. projects-service<br/>Projets, GPS/Geofence, Jalons, Budget, Droits"]
        JRN["3. journal-service<br/>Entrées, Incidents, Sync Offline, Vérif GPS"]
        MED["4. media-service<br/>Uploads signés, SHA-256, Compression, S3"]
        CHAT["5. chat-service<br/>Salons projet/jalon, WebSockets, Mentions"]
        DOC["6. documents-service<br/>Plans/Permis versionnés, Rapports PDF"]
        NOTIF["7. notifications-service<br/>WhatsApp, SMS, Email, Heures calmes"]
    end

    subgraph Infra["Infrastructure Partagée (Isolée par service)"]
        RMQ["RabbitMQ<br/>Événements immuables + DLQ"]
        PG["PostgreSQL<br/>(1 base + 1 user par service)"]
        RED["Redis<br/>Cache, Rate Limit, Pub/Sub WS"]
        S3["Stockage Objet S3 / MinIO<br/>Originaux, Miniatures, PDF"]
    end

    PWA -->|"HTTPS REST /v1 & WSS /ws"| GW
    GW --> ID
    GW --> PRJ
    GW --> JRN
    GW --> MED
    GW --> CHAT
    GW --> DOC
    GW --> NOTIF

    ID <--> RMQ
    PRJ <--> RMQ
    JRN <--> RMQ
    MED <--> RMQ
    CHAT <--> RMQ
    DOC <--> RMQ
    NOTIF <--> RMQ

    Services --- PG
    Services --- RED
    MED --- S3
    DOC --- S3
    CHAT --- S3
```

---

## 3. Catalogue des 7 microservices (MVP)

| # | Service | Dossier | Base dédiée | Responsabilité principale |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Identité** | `services/identity-service` | `btp_identity` | Auth OTP (WhatsApp/SMS/Email), JWT RS256 + JWKS, organisations, rôles globaux, abonnements, audit connexions. |
| 2 | **Projets & Géo-Périmètre** | `services/projects-service` | `btp_projects` | Projets (coordonnées GPS + rayon geofence), modèles de jalons, avancement pondéré, validation/contestation, participants & droits (source de vérité), budget par poste, échéancier, dépenses. |
| 3 | **Journal de chantier** | `services/journal-service` | `btp_journal` | Entrées versionnées (jamais supprimées), incidents (dont « grave »), sync par lots hors connexion (`/journal/sync`), contrôle de proximité GPS (Haversine) sur chaque entrée. |
| 4 | **Médias** | `services/media-service` | `btp_media` | Sessions d'upload signées et reprenables, empreinte SHA-256 (intégrité preuve), métadonnées EXIF/GPS immuables, compression & miniatures asynchrones, URLs signées 15 min. |
| 5 | **Chat & Échanges** | `services/chat-service` | `btp_chat` | Messagerie temps réel WebSockets (Socket.IO / Fastify WS + Redis Adapter), salons par chantier, fils contextuels rattachés à un jalon/photo/incident, pièces jointes, mentions `@`, sync offline des messages. |
| 6 | **Documents & Rapports** | `services/documents-service` | `btp_documents` | Coffre-fort documentaire versionné (plans, permis, contrats, factures), génération PDF mensuel sur instantané figé (copies locales), partage par lien signé. |
| 7 | **Notifications** | `services/notifications-service` | `btp_notifications` | Orchestration multi-canal (WhatsApp par défaut → fallback SMS → Email), résumé quotidien 18h Abidjan, heures calmes 21h–7h (sauf incident grave), escalade des messages chat non lus, déduplication stricte. |

---

## 4. Pile technologique retenue (Full-Stack TypeScript Unifié)

> **Arbitrage architecture** : Par rapport à la proposition initiale Laravel/PHP du cahier des charges (§6.1), la stack a été unifiée sur **Node.js 22 LTS + TypeScript** pour bénéficier d'un typage partagé bout-en-bout (`contracts/`, `packages/btp-shared/`, 7 microservices, PWA React), d'un moteur WebSocket natif léger pour `chat-service`, du traitement d'images ultra-rapide (`sharp`) pour `media-service` et d'une empreinte RAM réduite sur les conteneurs cloud.

| Couche | Technologie | Justification |
| :--- | :--- | :--- |
| **Backend Microservices** | **Node.js 22 LTS + TypeScript (NestJS + Fastify adapter)** | Architecture modulaire stricte (DI, Guards, OpenAPI auto), performances Fastify, 100 % TypeScript partagé avec la PWA. |
| **ORM & Migrations** | **Prisma ORM** (ou Drizzle) + PostgreSQL 16 | Typage strict, migrations reproductibles compatibles *Expand & Contract*, client isolé par service. |
| **Validation & Contrats** | **Zod** + OpenAPI 3.1 (`nestjs-zod` / `@nestjs/swagger`) | Schémas partagés entre backend et frontend, zéro dérive de contrat. |
| **Temps réel (Chat)** | **Socket.IO / `@fastify/websocket` + Redis Adapter** | WebSockets natifs non bloquants, très faible empreinte RAM par connexion, présence temps réel. |
| **Traitement Médias** | **`sharp` (libvips C++)** + AWS SDK v3 S3/MinIO | Compression photo < 1,5 Mo et miniatures ultra-rapides en streaming sans saturer la mémoire. |
| **Passerelle d'API** | Traefik v3 (ou Kong) | Routage dynamique Docker, TLS automatique, middleware JWT/Rate-Limit, injection `X-Correlation-Id`. |
| **Courtier de messages** | RabbitMQ 3.13+ (`amqplib` / NestJS Microservices) | Routage par topic (`project.{project_id}`), garanties d'ordre par projet, Dead Letter Queues (DLQ) et rejeu. |
| **Bases de données** | PostgreSQL 16 (avec extension PostGIS optionnelle) | Une base + un rôle PostgreSQL distinct par service ; calculs géospatiaux fiables. |
| **Cache & Queues locales** | Redis 7 + **BullMQ** | Limitation de débit, cache JWKS, présence Chat, files de jobs asynchrones fiables. |
| **Stockage Objet** | MinIO (dev/pilote) → S3 compatible (prod) | URLs présignées, reprise d'upload multipart, conservation des originaux chiffrés. |
| **Frontend PWA** | React + TypeScript + Vite + PWA (Workbox) + TailwindCSS v4 | Interface mobile-first fidèle à `design/`, installable sans store, IndexedDB (`Dexie.js`) pour le mode hors connexion. |
| **Cartographie & GPS** | Leaflet + OpenStreetMap (tuiles légères + cache offline) | Gratuit, léger pour faible connectivité 3G/4G, géorepérage et marqueurs photos/chantiers. |
| **Génération PDF** | Gotenberg (conteneur dédié) | Rendu HTML/CSS fidèle pour rapports mensuels propres et partageables sur WhatsApp. |
| **Observabilité** | Pino (Logs JSON) + OpenTelemetry + Prometheus/Grafana + Sentry | Corrélation bout en bout via `X-Correlation-Id`, alertes DLQ et latence. |

---

## 5. Sécurité & Intégrité des preuves

1. **Authentification** : OTP 6 chiffres (max 5 demandes/heure/numéro), JWT signé **RS256** (TTL 15 min) + Refresh Token révocable (30 jours). La passerelle valide la signature via `GET /v1/.well-known/jwks.json`.
2. **Autorisation double couche** :
   - Couche 1 : `organization_id` (cloisonnement tenant).
   - Couche 2 : copie locale `project_members` alimentée par `MemberGranted` / `MemberRevoked` (révocation propagée en < 10 s).
3. **Intégrité des preuves terrain (RG-12 & §6.6)** :
   - Les coordonnées GPS (`lat`, `lng`, `accuracy_m`) et l'horodatage de prise de vue sont capturés dans l'app au déclenchement de la caméra et scellés côté serveur avec le hash **SHA-256** du fichier original.
   - Toute photo importée depuis la galerie est explicitement taguée `source = "gallery_import"` (non probante).
   - La distance entre la position de prise de vue et le centre du chantier détermine le statut géospatial (`verified_on_site`, `outside_geofence`, `no_gps`).
4. **Confidentialité** : Aucun fichier public sur S3 ; URLs signées 15 min ; masquage des numéros complets et jetons dans les logs JSON ; sauvegardes quotidiennes chiffrées.

---

## 6. Évolution V2 et V3 (sans réécriture)

- **V2** : Extraction de `finance-service` depuis `projects-service`, ajout de `payments-service` (Orange Money, MTN MoMo, Wave), `billing-service`, `inspection-service` (rapports vérifiés par ingénieur), tableau de bord multi-chantiers promoteurs.
- **V3** : `analytics-service` (tableaux de bord institutionnels agrégés), `gov-integration-service` (connecteurs PCCC, GUPC, UXP Cybernetica), `ai-vision-service` (détection d'écarts photos vs avancement), `marketplace-service`.
