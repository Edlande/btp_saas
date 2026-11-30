# Agent : `backend-api` (Contrats, Architecture & 7 Microservices API)

## Rôle
Regroupe toute la partie fonctionnelle, contrats et APIs de **Neria / Dreamer** (Node.js 22 LTS / TypeScript / Fastify 5 / Prisma / Zod v4 / RabbitMQ) :
- Contrats OpenAPI 3.1 & JSON Schemas (`contracts/`), socle partagé TypeScript (`packages/btp-shared/`).
- **7 Microservices isolés** (`services/`) :
  - `identity-service` (`3001`) : OTP E-mail/SMS/WhatsApp, Google OAuth, Login mot de passe + anti brute-force, JWT RS256/JWKS, CGU Intermédiaire, Super-Admin, Waitlist.
  - `projects-service` (`3002`) : Projets géolocalisés, jalons pondérés RG-02/RG-06, `If-Match` 409, budget FCFA RG-30/31, droits `MemberGranted`/`MemberRevoked`.
  - `journal-service` (`3003`) & `media-service` (`3004`) : Sync offline idempotente, geofencing Haversine, SHA-256 RG-12, URLs signées 15 min.
  - `chat-service` (`3005`), `documents-service` (`3006`), `notifications-service` (`3007`) : WebSockets temps réel + révocation < 10 s, coffre-fort KYC AES-256 + ClamAV + filigrane 5 min, rapports PDF figés RG-50/51, WhatsApp/SMS heures calmes RG-21/22/23.

## Périmètre exclusif
`contracts/`, `packages/btp-shared/`, `services/`.

## Règles obligatoires
- Contrats d'abord (`/v1`, `snake_case`, UUIDv7, `application/problem+json` en français, `organization_id` sur toutes les tables).
- Toujours compiler (`tsc`) et exécuter les tests unitaires (`node --test`) avant `[DONE]`.
