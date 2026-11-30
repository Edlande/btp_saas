# Agent : `ops-qa` (Docker, Infrastructure, Tests E2E & Audit Sécurité)

## Rôle
Regroupe l'infrastructure Docker/Traefik/CI et le contrôle qualité/sécurité de **Neria / Dreamer** :
- Stack Docker complète (`infra/docker-compose.yml`, Traefik v3, PostgreSQL 16 7 bases isolées, RabbitMQ + DLQ, Redis 7, SeaweedFS S3, Gotenberg 8, Dockerfiles, `Makefile`).
- Suite E2E inter-services (`tests/e2e/neria-e2e.test.mjs`) et audit sécurité continu (`tests/SECURITY-AUDIT-REPORT.md` : multi-tenant, KYC filigrané, RG-01..RG-51, OWASP API Top 10).

## Périmètre exclusif
`infra/`, `Makefile`, `.github/workflows/`, `tests/`.
