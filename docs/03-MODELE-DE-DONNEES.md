# 03 — Modèle de Données (Par Microservice)

> **Règle absolue** : Chaque service possède sa propre base PostgreSQL et ses propres identifiants. Aucune clé étrangère n'existe entre services ; les références inter-services sont des UUID nus synchronisés via des copies locales alimentées par RabbitMQ.

---

## 1. Conventions communes à toutes les bases

- **Clés primaires** : `UUID` (UUID v7 triables par date).
- **Multi-tenant** : colonne `organization_id UUID NOT NULL` indexée sur toutes les tables métier, filtrée automatiquement par une Prisma Client Extension (`withOrganizationScope`).
- **Horodatage & Suppression logique** : `created_at TIMESTAMPTZ`, `updated_at TIMESTAMPTZ`, `deleted_at TIMESTAMPTZ NULL`. La suppression physique est réservée aux demandes RGPD / loi ivoirienne de protection des données.
- **Tables techniques obligatoires dans chaque service** :
  - `outbox_events` (`id`, `event_type`, `event_version`, `routing_key`, `project_id`, `organization_id`, `correlation_id`, `payload JSONB`, `published_at`, `created_at`).
  - `processed_events` (`event_id UUID PK`, `consumer_name`, `processed_at`) pour garantir l'idempotence.
  - `idempotency_keys` (`key VARCHAR(128) PK`, `request_hash`, `response_status`, `response_body JSONB`, `expires_at`) pour les `POST` (TTL 24h).

---

## 2. Schéma par service

### 2.1 `btp_identity` (`identity-service`)
- **`users`** : `id`, `full_name`, `phone_e164` (unique), `email` (nullable, unique), `global_role` (`owner`, `professional`, `admin`), `locale` (`fr_CI`), `consent_accepted_at`, `last_login_at`.
- **`otp_codes`** : `id`, `target` (phone/email), `channel` (`whatsapp`, `sms`, `email`), `code_hash`, `attempts`, `expires_at`, `consumed_at`.
- **`refresh_tokens`** : `id`, `user_id`, `token_hash`, `device_info`, `expires_at`, `revoked_at`.
- **`organizations`** : `id`, `name`, `type` (`individual`, `architect_firm`, `contractor`, `developer`), `country_code` (`CI`), `status`.
- **`organization_members`** : `id`, `organization_id`, `user_id`, `role` (`owner`, `admin`, `member`).
- **`subscriptions`** : `id`, `organization_id`, `plan_code` (`pilot_free`, `diaspora_15k`, `pro_40k`, `enterprise`), `max_active_projects`, `status` (`active`, `past_due_readonly`, `cancelled`), `readonly_since`, `current_period_end`.
- **`auth_audit_logs`** : `id`, `organization_id`, `user_id`, `action`, `ip_address`, `user_agent`, `correlation_id`, `created_at`.

### 2.2 `btp_projects` (`projects-service`)
- **`projects`** : `id`, `organization_id`, `name`, `construction_type` (`villa`, `immeuble`, `renovation`, `autre`), `address_text`, `city`, `commune`, `latitude DOUBLE PRECISION`, `longitude DOUBLE PRECISION`, `geofence_radius_m INT DEFAULT 200`, `permit_number`, `planned_start_date`, `planned_budget_fcfa BIGINT`, `global_progress_pct NUMERIC(5,2)`, `status` (`active`, `paused`, `completed`, `archived`), `version INT DEFAULT 1`.
- **`milestone_templates`** : `id`, `organization_id` (nullable si système), `code`, `name`, `items JSONB` (liste `{title, weight_pct, order}`).
- **`milestones`** : `id`, `organization_id`, `project_id`, `title`, `order_index`, `weight_pct NUMERIC(5,2)` (somme = 100%, RG-02), `progress_pct INT`, `status` (`upcoming`, `in_progress`, `completed`, `validated`, `contested`, `delayed`), `planned_end_date`, `actual_end_date`, `completed_at`, `auto_validate_at` (J+7, RG-05), `version INT DEFAULT 1`.
- **`milestone_validations`** : `id`, `organization_id`, `milestone_id`, `actor_user_id`, `decision` (`validated`, `contested`, `response_added`, `auto_validated`), `comment TEXT`, `created_at` (historique immuable, RG-06).
- **`project_members`** : `id`, `organization_id`, `project_id`, `user_id`, `project_role` (`owner`, `contractor`, `architect`, `inspector`), `joined_at`, `revoked_at`.
- **`project_invitations`** : `id`, `organization_id`, `project_id`, `phone_e164`, `email`, `project_role`, `token_hash`, `channel` (`whatsapp`, `sms`), `status` (`pending`, `accepted`, `expired`), `expires_at`.
- **`budget_lines`** : `id`, `organization_id`, `project_id`, `label`, `planned_amount_fcfa BIGINT`, `spent_amount_fcfa BIGINT DEFAULT 0`, `alert_90_sent BOOLEAN`, `alert_100_sent BOOLEAN`.
- **`expenses`** : `id`, `organization_id`, `project_id`, `budget_line_id`, `amount_fcfa BIGINT`, `expense_date`, `description`, `attachment_media_id UUID NULL`, `declared_by_user_id`.
- **`payment_schedules`** : `id`, `organization_id`, `project_id`, `milestone_id`, `expected_amount_fcfa BIGINT`, `paid_amount_fcfa BIGINT DEFAULT 0`, `status` (`planned`, `declared_paid`, `confirmed`), `declared_by_user_id`, `confirmed_by_user_id`.
- *Copies locales* : `local_users` (`user_id`, `full_name`, `phone_e164`), `local_org_limits` (`organization_id`, `max_active_projects`, `is_readonly`).

### 2.3 `btp_journal` (`journal-service`)
- **`journal_entries`** : `id`, `organization_id`, `project_id`, `milestone_id UUID NULL`, `author_user_id`, `client_entry_id UUID` (unique par projet pour idempotence offline), `entry_type` (`update`, `incident`, `delivery`, `inspection`), `severity` (`normal`, `important`, `critical`), `tags TEXT[]`, `body TEXT`, `captured_at TIMESTAMPTZ`, `latitude DOUBLE PRECISION NULL`, `longitude DOUBLE PRECISION NULL`, `gps_accuracy_m REAL NULL`, `distance_from_site_m REAL NULL`, `geo_status` (`verified_on_site`, `outside_geofence`, `no_gps`, `gallery_import`), `sync_status` (`pending_media`, `complete`), `current_version INT DEFAULT 1`.
- **`journal_entry_versions`** : `id`, `organization_id`, `journal_entry_id`, `version_number`, `body TEXT`, `tags TEXT[]`, `edited_by_user_id`, `created_at` (RG-13 : jamais de suppression définitive).
- **`journal_media_refs`** : `id`, `organization_id`, `journal_entry_id`, `media_id UUID`, `media_type` (`photo`, `video`), `source` (`camera_capture`, `gallery_import`), `status` (`pending`, `processed`, `rejected`), `thumb_key`, `captured_at`, `latitude`, `longitude`.
- *Copies locales* : `local_project_members` (`project_id`, `user_id`, `project_role`, `revoked_at`), `local_project_geofences` (`project_id`, `latitude`, `longitude`, `geofence_radius_m`).

### 2.4 `btp_media` (`media-service`)
- **`media_assets`** : `id`, `organization_id`, `project_id`, `uploader_user_id`, `context_type` (`journal`, `chat`, `document`, `expense`), `context_id UUID`, `media_type` (`photo`, `video`, `file`), `source` (`camera_capture`, `gallery_import`), `mime_type`, `size_bytes`, `sha256_hash VARCHAR(64)` (intégrité preuve), `original_s3_key`, `captured_at`, `latitude`, `longitude`, `gps_accuracy_m`, `status` (`uploading`, `processing`, `processed`, `rejected`).
- **`media_variants`** : `id`, `media_asset_id`, `variant_name` (`thumb`, `medium`, `compressed`), `s3_key`, `width`, `height`, `size_bytes`.
- **`upload_sessions`** : `id`, `organization_id`, `media_asset_id`, `s3_upload_id`, `expected_sha256`, `total_size_bytes`, `uploaded_bytes`, `expires_at`, `completed_at`.
- *Copies locales* : `local_project_members`.

### 2.5 `btp_chat` (`chat-service` — Zone d'échange temps réel)
- **`chat_channels`** : `id`, `organization_id`, `project_id`, `channel_type` (`project_general`, `milestone_thread`, `incident_thread`, `media_thread`, `direct`), `context_id UUID NULL` (id du jalon, incident ou média), `title`, `is_archived BOOLEAN DEFAULT FALSE`, `last_message_at`.
- **`chat_messages`** : `id`, `organization_id`, `project_id`, `channel_id`, `sender_user_id`, `client_message_id UUID` (idempotence offline), `message_type` (`text`, `media`, `location`, `system_event`), `body TEXT`, `media_id UUID NULL`, `latitude DOUBLE PRECISION NULL`, `longitude DOUBLE PRECISION NULL`, `reply_to_message_id UUID NULL`, `mentions UUID[]`, `created_at`, `edited_at`.
- **`chat_read_cursors`** : `channel_id`, `user_id`, `last_read_message_id`, `last_read_at` (PK composite `channel_id, user_id`).
- *Copies locales* : `local_project_members` (`project_id`, `user_id`, `full_name`, `project_role`, `revoked_at`).

### 2.6 `btp_documents` (`documents-service`)
- **`documents`** : `id`, `organization_id`, `project_id`, `category` (`plan`, `permit`, `contract`, `invoice`, `other`), `title`, `current_version INT`, `visibility` (`all_members`, `professionals_only`).
- **`document_versions`** : `id`, `organization_id`, `document_id`, `version_number`, `media_id UUID`, `uploaded_by_user_id`, `checksum_sha256`, `created_at`.
- **`reports`** : `id`, `organization_id`, `project_id`, `version_number`, `period_start`, `period_end`, `status` (`generating`, `ready`, `shared`), `pdf_s3_key`, `snapshot_json JSONB` (instantané figé immuable, RG-50), `signed_by_architect_id UUID NULL`, `shared_token_hash`, `shared_at`.
- *Copies locales* : `local_project_members`, `local_milestones_summary`, `local_journal_entries`, `local_budget_summary`.

### 2.7 `btp_notifications` (`notifications-service`)
- **`notification_preferences`** : `user_id PK`, `organization_id`, `preferred_channel` (`whatsapp`, `sms`, `email`), `digest_enabled BOOLEAN DEFAULT TRUE`, `digest_hour_abidjan INT DEFAULT 18`, `quiet_start_hour INT DEFAULT 21`, `quiet_end_hour INT DEFAULT 7`, `chat_offline_escalation BOOLEAN DEFAULT TRUE`.
- **`notification_templates`** : `code PK`, `channel`, `language`, `body_template`, `provider_template_name`.
- **`notification_logs`** : `id`, `organization_id`, `event_id UUID`, `recipient_user_id`, `channel`, `status` (`queued`, `deferred_quiet_hours`, `sent`, `delivered`, `failed`, `fallback_triggered`), `provider_message_id`, `error_detail`, `sent_at` (contrainte `UNIQUE (event_id, recipient_user_id, channel)` pour RG-23).
- *Copies locales* : `local_contacts` (`user_id`, `full_name`, `phone_e164`, `email`), `local_project_members`.
