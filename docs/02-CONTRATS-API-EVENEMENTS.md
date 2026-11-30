# 02 — Contrats d'API REST & Événements RabbitMQ

> **Principe** : Contrats d'abord (Contract-First). Toute implémentation dans `services/` doit respecter strictement les conventions et schémas ci-dessous.

---

## 1. Conventions globales d'API REST

| Règle | Standard obligatoire |
| :--- | :--- |
| **Préfixe & Format** | `/v1/...`, JSON UTF-8, ressources au pluriel en anglais, clés en `snake_case`. |
| **Identifiants** | **UUID v7** (triables chronologiquement), générés par le serveur ou par le client PWA pour la création hors connexion. |
| **Dates & Heure** | ISO 8601 UTC (`2026-11-28T18:00:00Z`). Affichage converti en `Africa/Abidjan` (UTC+0) côté client. |
| **Montants** | Entiers en **FCFA** sans décimales (`1500000` pour 1 500 000 FCFA). |
| **Pagination** | Par curseur uniquement : `?cursor=<opaque>&limit=50` (max `100`). Jamais de `?page=`. |
| **Idempotence** | En-tête `Idempotency-Key: <uuid>` obligatoire sur tout `POST` de création (déduplication 24h). |
| **Concurrence** | En-tête `If-Match: "<version>"` sur les `PATCH`/`PUT` critiques ; conflit → HTTP `409 Conflict` avec état actuel. |
| **Corrélation** | En-tête `X-Correlation-Id` injecté par la passerelle et propagé dans les logs et événements. |
| **Erreurs** | RFC 9457 `application/problem+json` avec messages utilisateur en **français**. |

### Format d'erreur standard (`application/problem+json`)

```json
{
  "type": "https://api.saas-btp.ci/problems/validation-error",
  "title": "Données invalides",
  "status": 422,
  "detail": "La somme des poids des jalons doit être égale à 100 %.",
  "correlation_id": "019372a1-8c3e-7f00-9c12-4a2b1c9d0001",
  "errors": {
    "milestones": ["La somme actuelle est de 95 % au lieu de 100 %."]
  }
}
```

---

## 2. Catalogue des endpoints par service (`/v1`)

### 2.1 `identity-service`
| Méthode | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/v1/auth/otp/request` | Demande OTP par téléphone (WhatsApp/SMS) ou e-mail (max 5/h/numéro). |
| `POST` | `/v1/auth/otp/verify` | Vérifie OTP → retourne `access_token` (RS256, 15 min) + `refresh_token` (30 j). |
| `POST` | `/v1/auth/refresh` | Renouvelle l'access token (rotation du refresh token). |
| `POST` | `/v1/auth/logout` | Révoque le refresh token courant. |
| `GET` | `/v1/.well-known/jwks.json` | Clés publiques RS256 pour la passerelle et les services. |
| `GET` | `/v1/me` | Profil utilisateur, organisations et rôle global. |
| `POST` | `/v1/organizations` | Crée une organisation (cabinet, entreprise, promoteur). |
| `POST` | `/v1/organizations/{id}/members` | Ajoute un membre à une organisation. |
| `GET` | `/v1/subscriptions/current` | Statut de l'abonnement, limites de projets et mode lecture seule (RG-42). |

### 2.2 `projects-service` (Projets, Jalons, Géolocalisation & Budget)
| Méthode | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/v1/milestone-templates` | Liste des modèles préremplis (`villa`, `immeuble`, `renovation`). |
| `POST` | `/v1/projects` | Crée un projet (avec `latitude`, `longitude`, `geofence_radius_m`, modèle de jalons, budget prévisionnel). |
| `GET` | `/v1/projects` | Liste des projets de l'utilisateur (avec coordonnées GPS pour vue carte). |
| `GET` | `/v1/projects/{id}` | Détail projet, avancement global calculé (RG-02), jalons, participants, synthèse budget. |
| `PATCH` | `/v1/projects/{id}/location` | Met à jour la position GPS et le rayon de géorepérage du chantier. |
| `POST` | `/v1/projects/{id}/invitations` | Invite propriétaire/entrepreneur/architecte (lien WhatsApp/SMS). |
| `DELETE` | `/v1/projects/{id}/members/{user_id}` | Révoque l'accès d'un participant (RG-41, propagation < 10 s). |
| `PATCH` | `/v1/projects/{id}/milestones/{mid}` | Met à jour avancement %, statut (`in_progress`, `completed`) avec `If-Match`. |
| `POST` | `/v1/projects/{id}/milestones/{mid}/validation` | Propriétaire valide (`approved`) ou conteste (`contested` + motif obligatoire, RG-06). |
| `GET` / `POST` | `/v1/projects/{id}/budget-lines` | Liste / crée les postes budgétaires (FCFA entier). |
| `POST` | `/v1/projects/{id}/expenses` | Enregistre une dépense déclarative (déclenche alerte 90% / 100%, RG-30). |
| `GET` / `PATCH` | `/v1/projects/{id}/payment-schedules/{sid}` | Suit les paiements par jalon (`planned` → `declared_paid` → `confirmed`, RG-32). |

### 2.3 `journal-service` (Journal terrain, Incidents & Preuves GPS)
| Méthode | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/v1/projects/{id}/journal/entries` | Crée une entrée (texte, type, étiquettes, `captured_at`, `gps`, `client_entry_id`). Idempotent. |
| `POST` | `/v1/projects/{id}/journal/sync` | Synchronisation par lot hors connexion (jusqu'à 100 entrées/lot). |
| `PATCH` | `/v1/projects/{id}/journal/entries/{eid}` | Crée une nouvelle version de l'entrée (RG-13, historique conservé). |
| `GET` | `/v1/projects/{id}/journal` | Fil chronologique paginé par curseur (filtres : `type`, `milestone_id`, `geo_status`). |
| `GET` | `/v1/projects/{id}/journal/map` | Retourne les points géolocalisés (GeoJSON léger) des photos et incidents du chantier. |

### 2.4 `media-service`
| Méthode | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/v1/media/uploads` | Initialise une session d'upload (URL signée S3/MinIO, support reprise multipart). |
| `POST` | `/v1/media/uploads/{id}/complete` | Finalise l'upload, vérifie le `sha256` et déclenche compression + miniatures. |
| `GET` | `/v1/media/{id}/url?variant=thumb\|medium\|original` | Retourne une URL de lecture signée valide 15 min après contrôle d'accès projet. |

### 2.5 `chat-service` (Zone d'échange temps réel)
| Méthode | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/v1/projects/{id}/channels` | Liste les canaux du chantier (canal général `#general` + fils contextuels jalons/incidents). |
| `POST` | `/v1/projects/{id}/channels` | Ouvre un fil contextuel rattaché à un `milestone_id`, `journal_entry_id` ou `media_id`. |
| `GET` | `/v1/channels/{cid}/messages` | Historique paginé par curseur (`?cursor=&limit=50`). |
| `POST` | `/v1/channels/{cid}/messages` | Envoie un message (texte, pièce jointe `media_id`, mentions `@user_id`, position GPS optionnelle, `client_message_id` idempotent). |
| `POST` | `/v1/channels/{cid}/messages/sync` | Synchronise un lot de messages rédigés hors connexion. |
| `POST` | `/v1/channels/{cid}/read` | Met à jour le curseur de lecture (`last_read_message_id`). |
| `WSS` | `/ws/chat` | Canal WebSocket temps réel (événements `message.created`, `typing`, `presence`, `read_receipt`). |

### 2.6 `documents-service`
| Méthode | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` / `POST` | `/v1/projects/{id}/documents` | Liste / dépose un document versionné (`plan`, `permit`, `contract`, `invoice`). |
| `POST` | `/v1/projects/{id}/reports` | Génère un rapport PDF périodique sur instantané figé (RG-50). |
| `GET` | `/v1/reports/{id}` | Consulte les métadonnées et URL signée du PDF. |
| `POST` | `/v1/reports/{id}/share` | Génère un lien de partage signé (immuable, RG-51) et déclenche l'envoi WhatsApp. |

### 2.7 `notifications-service`
| Méthode | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` / `PUT` | `/v1/me/notification-preferences` | Règle canal préféré (WhatsApp/SMS/Email), digest 18h vs temps réel, alertes chat. |
| `GET` | `/v1/notifications` | Historique des notifications reçues par l'utilisateur. |
| `POST` | `/v1/webhooks/whatsapp` | Réception des statuts de livraison WhatsApp Business API (bascule SMS si échec, RG-22). |
| `POST` | `/v1/webhooks/sms` | Réception des statuts de livraison passerelle SMS locale. |

---

## 3. Enveloppe commune & Catalogue des événements RabbitMQ

### Enveloppe JSON immuable (v1)

```json
{
  "event_id": "019372a1-9b10-7a22-8f11-000000000001",
  "event_type": "JournalEntryAdded",
  "event_version": 1,
  "occurred_at": "2026-11-28T10:15:32Z",
  "producer": "journal-service",
  "correlation_id": "019372a1-8c3e-7f00-9c12-4a2b1c9d0001",
  "organization_id": "01937000-0000-7000-8000-000000000010",
  "project_id": "01937100-0000-7000-8000-000000000042",
  "payload": {}
}
```

- **Exchange** : `btp.events` (type `topic`).
- **Routing key** : `{domain}.{event_type}.v{version}` + en-tête `x-project-id` pour garantir l'ordre par projet.
- **Retry & DLQ** : 3 tentatives (backoff 5 s, 30 s, 5 min) puis transfert vers `btp.events.dlq` avec alerte ops.

### Matrice complète des événements (MVP + Chat + Géo)

| Événement | Producteur | Consommateurs | Effet métier |
| :--- | :--- | :--- | :--- |
| `UserRegistered` | `identity` | `projects`, `notifications` | Rattache invitations en attente, message de bienvenue. |
| `OrganizationCreated` | `identity` | `notifications` | Initialisation quotas et bienvenue organisation. |
| `SubscriptionChanged` | `identity` | `projects` | Met à jour la limite de projets et le mode lecture seule (RG-42). |
| `ProjectCreated` | `projects` | `journal`, `chat`, `documents` | Initialise copies locales (dont GPS/geofence) et crée le canal `#general` dans `chat-service`. |
| `ProjectLocationUpdated` | `projects` | `journal` | Met à jour le centre GPS et le rayon de géorepérage local pour la vérification terrain. |
| `MemberGranted` / `MemberRevoked` | `projects` | `journal`, `media`, `chat`, `documents`, `notifications` | Synchronise les droits locaux et révoque immédiatement les accès WebSocket/S3 (< 10 s). |
| `MilestoneCompleted` | `projects` | `notifications`, `chat` | Alerte immédiate propriétaire + message système dans le canal du projet. |
| `MilestoneValidated` | `projects` | `notifications`, `documents`, `chat` | Notification, archivage rapport, message système dans le chat. |
| `MilestoneContested` | `projects` | `notifications`, `chat` | Alerte responsable + ouvre/épingle automatiquement un fil de discussion contextuel dans le chat. |
| `BudgetThresholdExceeded` | `projects` | `notifications`, `documents` | Alerte dépassement 90% / 100% du poste (RG-30). |
| `JournalEntryAdded` | `journal` | `documents`, `notifications` | Alimente le rapport mensuel et le résumé quotidien 18h. |
| `IncidentReported` | `journal` | `notifications`, `chat` | Si `severity = critical` : alerte immédiate (même hors 7h-21h, RG-14/RG-21) + fil d'incident dans le chat. |
| `GeoVerificationFlagged` | `journal` | `notifications`, `documents` | Signale une photo/entrée prise hors périmètre geofence du chantier. |
| `MediaUploaded` / `MediaProcessed` / `MediaRejected` | `media` | `journal`, `chat`, `documents` | Passe l'entrée ou la pièce jointe chat de `pending` à `ready` avec miniature disponible. |
| `ChatMessagePosted` | `chat` | `notifications` | Si un destinataire mentionné (`@`) ou propriétaire est hors ligne depuis > 5 min, déclenche notification WhatsApp/SMS (selon préférences et heures calmes). |
| `DocumentAdded` / `ReportGenerated` / `ReportShared` | `documents` | `notifications`, `chat` | Envoie lien PDF par WhatsApp et poste le rapport dans le canal du projet. |
