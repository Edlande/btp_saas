# 04 — Spécification Détaillée : Zone d'Échange (Chat) & Géolocalisation

> Ce document précise les deux fonctionnalités prioritaires ajoutées au périmètre MVP : la **zone d'échange temps réel intégrée au SaaS** et le **système de géolocalisation / géorepérage (geofencing)**.

---

## PARTIE A — Zone d'Échange / Chat Temps Réel (`chat-service`)

### 1. Objectif produit
Éviter la dispersion des échanges sur des groupes WhatsApp personnels non archivés où les décisions (validations, choix de matériaux, contestations de jalons) se perdent. Le chat est **intégré dans le SaaS**, **structuré par chantier et par contexte**, **opposable (historique immuable)** et **connecté au pont WhatsApp/SMS** pour les utilisateurs hors ligne (notamment la diaspora).

### 2. Architecture des canaux
Chaque projet possède automatiquement :
1. **Un canal général (`#general`)** : créé automatiquement à la réception de `ProjectCreated`. Regroupe tous les participants actifs du chantier (propriétaire, entrepreneur, architecte).
2. **Des fils contextuels automatiques ou manuels** :
   - **Fil de jalon (`milestone_thread`)** : ouvert automatiquement lorsqu'un jalon est contesté (`MilestoneContested`, RG-06) ou à la demande depuis la fiche jalon.
   - **Fil d'incident (`incident_thread`)** : ouvert automatiquement lorsqu'un incident `important` ou `critical` est déclaré (`IncidentReported`).
   - **Fil sur photo/entrée (`media_thread`)** : permet au propriétaire de poser une question directement sur une photo du journal.
3. **Messages système automatiques** : les événements clés (`MilestoneCompleted`, `MilestoneValidated`, `ReportShared`) publient une carte structurée non modifiable dans `#general` pour garder une chronologie unifiée.

### 3. Fonctionnalités temps réel & terrain
- **WebSockets sécurisés (`/ws/chat`)** : authentification par JWT RS256, vérification de l'appartenance au projet dans `local_project_members`. Dès réception de `MemberRevoked`, la connexion WebSocket du membre révoqué est déconnectée de force en < 10 s.
- **Indicateurs temps réel** : présence en ligne (Redis), indicateur « en train d'écrire... », accusés de lecture (`chat_read_cursors`), compteur de messages non lus par chantier.
- **Mentions `@`** : `@proprietaire`, `@architecte`, `@chef` ou mention directe d'un membre.
- **Pièces jointes & localisation** : envoi de photos (via `media-service`, compressées < 1,5 Mo), documents PDF, ou partage de point GPS instantané (« Je suis sur le chantier / chez le fournisseur »).
- **Mode hors connexion (Offline Queue)** :
  - Un chef de chantier peut rédiger des messages sans réseau.
  - La PWA génère un `client_message_id` (UUID v7), l'affiche avec une icône « en attente d'envoi » dans IndexedDB et synchronise automatiquement par lot (`POST /v1/channels/{cid}/messages/sync`) au retour de la connexion.
- **Escalade intelligente vers WhatsApp / SMS** :
  - Si un message contient une `@mention` ou est envoyé dans un fil de contestation/incident et que le destinataire n'est pas connecté sur le SaaS depuis plus de **5 minutes**, `chat-service` émet `ChatMessagePosted`.
  - `notifications-service` envoie alors une alerte WhatsApp (ou SMS en fallback) contenant un extrait du message et un lien profond direct vers le fil concerné, tout en respectant les heures calmes (7h–21h Abidjan, sauf incident grave).

---

## PARTIE B — Géolocalisation, Cartographie & Géorepérage (Geofencing)

### 1. Objectif produit
Résoudre le problème n°1 de confiance (surtout pour la diaspora) : **prouver que les photos, vidéos et visites proviennent réellement du bon chantier, à la bonne date**, et offrir une **vue cartographique claire** des chantiers et de leurs preuves terrain.

### 2. Localisation du chantier (`projects-service`)
Lors de la création d'un projet (F-10) :
- Saisie d'adresse libre + sélection précise sur une **carte interactive Leaflet / OpenStreetMap** (ou bouton « Utiliser ma position GPS actuelle » si le professionnel est sur le terrain).
- Enregistrement des coordonnées :
  - `latitude`, `longitude` (WGS84),
  - `geofence_radius_m` : rayon de tolérance du chantier en mètres (par défaut **200 m**, réglable entre `50 m` et `2000 m` pour les grands lotissements).
- Toute mise à jour émet `ProjectLocationUpdated` vers `journal-service`.

### 3. Capture GPS probante sur le terrain (`frontend-pwa` + `journal-service` + `media-service`)
- **Capture native non modifiable (F-20 / RG-12)** :
  - À l'ouverture de l'appareil photo dans la PWA, l'application interroge `navigator.geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 10000 })`.
  - Elle verrouille `captured_at`, `latitude`, `longitude`, `gps_accuracy_m` et marque `source = "camera_capture"`.
  - Ces champs ne sont exposés dans aucun champ éditable de l'interface.
- **Import galerie** :
  - Autorisé pour dépanner (ex. photo prise hors app), mais strictement marqué `source = "gallery_import"` et `geo_status = "gallery_import"` avec un bandeau visuel distinct (« Photo importée — non certifiée GPS »).
- **Scellement d'intégrité** :
  - `media-service` calcule et vérifie l'empreinte **SHA-256** du fichier original pour garantir qu'il n'a pas été altéré entre la prise de vue et le stockage S3.

### 4. Moteur de Géorepérage (Geofencing Haversine)
À la réception d'une entrée dans `journal-service`, le serveur calcule automatiquement la distance au sol $d$ entre la position de prise de vue $(\phi_1, \lambda_1)$ et le centre du chantier $(\phi_2, \lambda_2)$ via la formule de **Haversine** :

$$d = 2 R \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta\phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta\lambda}{2}\right)}\right)$$

où $R = 6\,371\,000\text{ m}$.

**Règle de classification `geo_status`** :
| Condition | `geo_status` | Badge UI | Événement |
| :--- | :--- | :--- | :--- |
| `source = gallery_import` | `gallery_import` | Gris : « Importée galerie » | Aucun |
| Pas de coordonnées GPS reçues | `no_gps` | Orange : « Position GPS indisponible » | Aucun |
| $d \le \text{geofence\_radius\_m} + \min(\text{gps\_accuracy\_m}, 100)$ | `verified_on_site` | Vert : « Vérifiée sur chantier (±Xm) » | Aucun |
| $d > \text{geofence\_radius\_m} + \min(\text{gps\_accuracy\_m}, 100)$ | `outside_geofence` | Rouge : « Hors périmètre (à X km) » | Publie `GeoVerificationFlagged` |

### 5. Expérience cartographique (PWA)
1. **Carte de fiche chantier** : affiche le marqueur du chantier, le cercle de geofence, et les points géolocalisés des dernières photos/incidents (endpoint `GET /v1/projects/{id}/journal/map`). Cliquer sur un point ouvre la photo horodatée.
2. **Vue multi-chantiers (carte globale)** : affiche tous les chantiers de l'utilisateur/organisation avec code couleur d'état (vert = à jour, orange = en retard, rouge = incident grave) — prépare directement F-60 (V2) et F-70 (V3 institutionnel).
3. **Optimisation faible connectivité** : mise en cache des tuiles OpenStreetMap de la zone du chantier via Service Worker Workbox pour consultation même en zone rurale ou 3G instable.
