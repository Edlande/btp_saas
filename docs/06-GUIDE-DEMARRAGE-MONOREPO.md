# 06 — Guide de Démarrage & Structure du Monorepo

> Ce guide définit l'arborescence officielle du monorepo `saas-btp`, les règles de propriété des dossiers par sous-agent et la Définition de « Terminé » (DoD).

---

## 1. Arborescence cible du monorepo

```text
saas-btp/
├── AGENTS.md                           # Règles globales du projet (lue par tous les agents)
├── .agents/
│   ├── orchestrator/
│   │   ├── ORCHESTRATOR.md             # Protocole du chef d'orchestre (orchestrator)
│   │   └── registry.json               # Registre structuré des 7 sous-agents & périmètres
│   ├── skills/
│   │   └── orchestrator/
│   │       └── SKILL.md                # Skill activable pour piloter les sous-agents
│   └── subagents/                      # Fiches de rôle des 8 sous-agents spécialisés
│       ├── ui-ux-designer.md
│       ├── architect-contracts.md
│       ├── backend-core.md
│       ├── backend-field-geo.md
│       ├── backend-realtime-comms.md
│       ├── frontend-pwa.md
│       ├── qa-security.md
│       └── devops-infra.md
├── design/                             # Propriétaire : ui-ux-designer (Design System & Maquettes)
├── docs/                               # Documentation produit & technique (source de vérité)
│   ├── Cahier des charges – Plateforme SaaS de suivi de chantiers BTP.md
│   ├── Cahier des charges – Plateforme SaaS de suivi de chantiers BTP.pdf
│   ├── etude_saas_btp_cote_divoire.xlsx
│   ├── 01-ARCHITECTURE.md
│   ├── 02-CONTRATS-API-EVENEMENTS.md
│   ├── 03-MODELE-DE-DONNEES.md
│   ├── 04-CHAT-ET-GEOLOCALISATION.md
│   ├── 05-BACKLOG-ET-PLAN-EXECUTION.md
│   └── 06-GUIDE-DEMARRAGE-MONOREPO.md
├── contracts/                          # Propriétaire : architect-contracts
│   ├── openapi/                        # Spécifications OpenAPI 3.1 (/v1) par service
│   └── events/                         # JSON Schemas des événements RabbitMQ
├── packages/                           # Bibliothèques internes partagées
│   └── btp-shared/                     # Outbox, Idempotency, Problem+JSON, TenantScope
├── services/                           # 7 microservices indépendants (Node.js 22 LTS / TypeScript — NestJS + Fastify + Prisma)
│   ├── identity-service/               # Propriétaire : backend-core
│   ├── projects-service/               # Propriétaire : backend-core
│   ├── journal-service/                # Propriétaire : backend-field-geo
│   ├── media-service/                  # Propriétaire : backend-field-geo
│   ├── chat-service/                   # Propriétaire : backend-realtime-comms
│   ├── documents-service/              # Propriétaire : backend-realtime-comms
│   └── notifications-service/          # Propriétaire : backend-realtime-comms
├── apps/
│   └── pwa/                            # Propriétaire : frontend-pwa (React/TS/Vite/PWA/Leaflet)
├── infra/                              # Propriétaire : devops-infra
│   ├── docker-compose.yml              # Stack locale complète
│   ├── traefik/                        # Règles passerelle API & WebSocket
│   ├── postgres/                       # Script d'init des 7 bases & utilisateurs isolés
│   ├── rabbitmq/                       # Définitions exchanges, queues et DLQ
│   └── observability/                  # Prometheus, Grafana, OpenTelemetry
└── tests/                              # Propriétaire : qa-security
    ├── contract/                       # Tests de contrat OpenAPI & Events
    ├── e2e/                            # Parcours critiques MVP + Chat + Géo
    └── load/                           # Scénarios k6
```

---

## 2. Règles de développement obligatoires

1. **Aucune modification de code métier sans contrat à jour** dans `contracts/`.
2. **Zéro collision entre sous-agents** : chaque sous-agent ne modifie que les répertoires qui lui sont attribués dans `.agents/orchestrator/registry.json`.
3. **Migrations rétrocompatibles** : toujours appliquer la stratégie *Expand & Contract* (ajouter → migrer → supprimer dans un second déploiement).
4. **Langue** :
   - Code, noms de tables, colonnes, endpoints REST et noms d'événements en **anglais** (`snake_case` JSON/SQL, `PascalCase` événements).
   - Textes UI, messages d'erreurs `application/problem+json`, notifications WhatsApp/SMS et documentation produit en **français** (vocabulaire terrain simple).
5. **Secrets** : jamais de token, mot de passe ou clé privée RS256 dans Git. Chaque service fournit un `.env.example` documenté.

---

## 3. Définition de « Terminé » (Definition of Done)

Une tâche ou un lot livré par un sous-agent n'est accepté par `orchestrator` que si :
- [ ] Les contrats OpenAPI / JSON Schema correspondants sont respectés à 100 %.
- [ ] Les tests unitaires (règles RG-01..RG-51) et de cloisonnement multi-tenant (`organization_id`) passent.
- [ ] Les logs sont au format JSON avec `correlation_id` et sans données sensibles.
- [ ] La revue `qa-security` est passée sans anomalie bloquante.
- [ ] La documentation impactée est mise à jour.
