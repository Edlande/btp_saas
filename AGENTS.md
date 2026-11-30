# Règles du Projet — Plateforme SaaS BTP (**Neria / Dreamer**)

Ce dépôt héberge le projet personnel **Neria** *(nom alternatif : **Dreamer**)* : une **Plateforme SaaS d'intermédiation technologique** pour le suivi de projets immobiliers et chantiers BTP (Côte d'Ivoire & Diaspora), articulée autour de **3 portails** (**Site Grand Public / Landing**, **Espace Personnel Propriétaires & Prestataires**, **Cockpit Super-Admin Fondateur**), avec **Chat temps réel**, **géolocalisation / geofencing** et **coffre-fort sécurisé pour documents terrain**.

---

## 1. Sources de vérité obligatoires

Avant toute conception ou implémentation, consulter :
- [Cahier des charges v1.1](file:///c:/Users/KASPYDEVOPS/.gemini/projets/saas-btp/docs/Cahier%20des%20charges%20%E2%80%93%20Plateforme%20SaaS%20de%20suivi%20de%20chantiers%20BTP.md)
- [01 — Architecture Technique](file:///c:/Users/KASPYDEVOPS/.gemini/projets/saas-btp/docs/01-ARCHITECTURE.md)
- [02 — Contrats API & Événements](file:///c:/Users/KASPYDEVOPS/.gemini/projets/saas-btp/docs/02-CONTRATS-API-EVENEMENTS.md)
- [03 — Modèle de Données](file:///c:/Users/KASPYDEVOPS/.gemini/projets/saas-btp/docs/03-MODELE-DE-DONNEES.md)
- [04 — Chat Temps Réel & Géolocalisation](file:///c:/Users/KASPYDEVOPS/.gemini/projets/saas-btp/docs/04-CHAT-ET-GEOLOCALISATION.md)
- [05 — Backlog & Plan d'Exécution](file:///c:/Users/KASPYDEVOPS/.gemini/projets/saas-btp/docs/05-BACKLOG-ET-PLAN-EXECUTION.md)
- [06 — Guide Monorepo](file:///c:/Users/KASPYDEVOPS/.gemini/projets/saas-btp/docs/06-GUIDE-DEMARRAGE-MONOREPO.md)
- [07 — 3 Portails, Sécurité Intermédiaire & Pré-Lancement](file:///c:/Users/KASPYDEVOPS/.gemini/projets/saas-btp/docs/07-PORTAILS-ADMIN-SECURITE-COMMS.md)

---

## 2. Architecture & Invariants Non Négociables

1. **7 Microservices isolés (Node.js 22 LTS / TypeScript — NestJS + Fastify + Prisma)** : `identity-service`, `projects-service`, `journal-service`, `media-service`, `chat-service`, `documents-service`, `notifications-service`. Chacun a sa propre base PostgreSQL ; aucune lecture directe dans la base d'un autre service.
2. **Contrats d'abord** : REST `/v1`, JSON `snake_case`, UUID v7, dates ISO 8601 UTC, montants entiers en **FCFA**, pagination par curseur, `Idempotency-Key`, `If-Match`, erreurs `application/problem+json` en français. Types & schémas Zod partagés en TypeScript via `packages/btp-shared/`.
3. **Événements RabbitMQ** : Transactional Outbox + consommateurs idempotents (`processed_events`) + DLQ après 3 tentatives.
4. **Cloisonnement Multi-Tenant** : `organization_id` obligatoire sur toutes les tables métier + Global Scope automatique + vérification locale `local_project_members`.
5. **Preuves terrain & Géolocalisation** : Horodatage, GPS (`lat`, `lng`, `accuracy_m`) et SHA-256 non modifiables ; classification geofence Haversine (`verified_on_site`, `outside_geofence`, `no_gps`, `gallery_import`).
6. **Chat temps réel intégré** : WebSockets sécurisés par JWT RS256, canal `#general` par projet + fils contextuels (jalon, incident, photo), file hors ligne IndexedDB, révocation WS < 10 s sur `MemberRevoked`.
7. **Mobile-first & Hors connexion** : Interface PWA utilisable d'une main en plein soleil, compression image < 1,5 Mo, vidéos ≤ 60 s, synchronisation par lots sans perte.
8. **Veille & Documentation Officielle Obligatoire** : Avant de scaffolder un service, choisir une librairie ou implémenter une API critique, **chaque sous-agent doit consulter les pages de documentation officielles à jour** (via recherche web) pour appliquer les dernières versions stables, bonnes pratiques et correctifs de sécurité (ne jamais se fier à des API obsolètes).
9. **Design-First pour l'UI** : Aucun écran PWA n'est codé avant validation du Design System et des maquettes interactives produites par `ui-ux-designer` dans `design/`.

---

## 3. Orchestration Multi-Agents (`orchestrator`)

Le développement est piloté par l'**Orchestrateur (`orchestrator`)** défini dans :
- `.agents/orchestrator/ORCHESTRATOR.md`
- `.agents/orchestrator/registry.json`
- `.agents/skills/orchestrator/SKILL.md`

### Équipe resserrée de 4 sous-agents spécialisés (`.agents/subagents/`)
| Sous-agent | Objectif | Périmètre exclusif |
| :--- | :--- | :--- |
| `product-design` | **Visuel & Frontend** | `design/`, `apps/web/`, `apps/pwa/`, `apps/admin/` |
| `backend-api` | **Fonctionnel & API** | `contracts/`, `packages/btp-shared/`, `services/` (7 microservices) |
| `ops-qa` | **Docker, Infra & Sécurité** | `infra/`, `Makefile`, `.github/workflows/`, `tests/` |
| `brand-growth` | **Branding, Affiches & Marché** | `marketing/` |

**Règle d'or** : Aucun sous-agent ne modifie un fichier hors de son périmètre exclusif. Toute demande transversale passe par `orchestrator`.
