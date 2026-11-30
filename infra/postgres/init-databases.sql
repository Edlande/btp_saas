-- =============================================================================
-- Plateforme SaaS BTP — Initialisation PostgreSQL 16 (7 bases & 7 rôles isolés)
-- Exécuté automatiquement au premier démarrage via /docker-entrypoint-initdb.d/
-- Utilise \getenv (psql 15+) : zéro mot de passe en dur dans le dépôt Git.
-- =============================================================================

\set ON_ERROR_STOP on

-- Lecture des mots de passe depuis les variables d'environnement du conteneur
\getenv pw_identity      DB_IDENTITY_PASSWORD
\getenv pw_projects      DB_PROJECTS_PASSWORD
\getenv pw_journal       DB_JOURNAL_PASSWORD
\getenv pw_media         DB_MEDIA_PASSWORD
\getenv pw_chat          DB_CHAT_PASSWORD
\getenv pw_documents     DB_DOCUMENTS_PASSWORD
\getenv pw_notifications DB_NOTIFICATIONS_PASSWORD

-- =============================================================================
-- 1. identity-service -> btp_identity / btp_identity_user
-- =============================================================================
CREATE ROLE btp_identity_user WITH LOGIN PASSWORD :'pw_identity' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE btp_identity OWNER btp_identity_user ENCODING 'UTF8' TEMPLATE template0;
REVOKE CONNECT ON DATABASE btp_identity FROM PUBLIC;
GRANT CONNECT ON DATABASE btp_identity TO btp_identity_user;

\c btp_identity
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT ALL ON SCHEMA public TO btp_identity_user;

-- =============================================================================
-- 2. projects-service -> btp_projects / btp_projects_user
-- =============================================================================
\c postgres
CREATE ROLE btp_projects_user WITH LOGIN PASSWORD :'pw_projects' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE btp_projects OWNER btp_projects_user ENCODING 'UTF8' TEMPLATE template0;
REVOKE CONNECT ON DATABASE btp_projects FROM PUBLIC;
GRANT CONNECT ON DATABASE btp_projects TO btp_projects_user;

\c btp_projects
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT ALL ON SCHEMA public TO btp_projects_user;

-- =============================================================================
-- 3. journal-service -> btp_journal / btp_journal_user
-- =============================================================================
\c postgres
CREATE ROLE btp_journal_user WITH LOGIN PASSWORD :'pw_journal' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE btp_journal OWNER btp_journal_user ENCODING 'UTF8' TEMPLATE template0;
REVOKE CONNECT ON DATABASE btp_journal FROM PUBLIC;
GRANT CONNECT ON DATABASE btp_journal TO btp_journal_user;

\c btp_journal
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT ALL ON SCHEMA public TO btp_journal_user;

-- =============================================================================
-- 4. media-service -> btp_media / btp_media_user
-- =============================================================================
\c postgres
CREATE ROLE btp_media_user WITH LOGIN PASSWORD :'pw_media' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE btp_media OWNER btp_media_user ENCODING 'UTF8' TEMPLATE template0;
REVOKE CONNECT ON DATABASE btp_media FROM PUBLIC;
GRANT CONNECT ON DATABASE btp_media TO btp_media_user;

\c btp_media
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT ALL ON SCHEMA public TO btp_media_user;

-- =============================================================================
-- 5. chat-service -> btp_chat / btp_chat_user
-- =============================================================================
\c postgres
CREATE ROLE btp_chat_user WITH LOGIN PASSWORD :'pw_chat' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE btp_chat OWNER btp_chat_user ENCODING 'UTF8' TEMPLATE template0;
REVOKE CONNECT ON DATABASE btp_chat FROM PUBLIC;
GRANT CONNECT ON DATABASE btp_chat TO btp_chat_user;

\c btp_chat
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT ALL ON SCHEMA public TO btp_chat_user;

-- =============================================================================
-- 6. documents-service -> btp_documents / btp_documents_user
-- =============================================================================
\c postgres
CREATE ROLE btp_documents_user WITH LOGIN PASSWORD :'pw_documents' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE btp_documents OWNER btp_documents_user ENCODING 'UTF8' TEMPLATE template0;
REVOKE CONNECT ON DATABASE btp_documents FROM PUBLIC;
GRANT CONNECT ON DATABASE btp_documents TO btp_documents_user;

\c btp_documents
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT ALL ON SCHEMA public TO btp_documents_user;

-- =============================================================================
-- 7. notifications-service -> btp_notifications / btp_notifications_user
-- =============================================================================
\c postgres
CREATE ROLE btp_notifications_user WITH LOGIN PASSWORD :'pw_notifications' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE btp_notifications OWNER btp_notifications_user ENCODING 'UTF8' TEMPLATE template0;
REVOKE CONNECT ON DATABASE btp_notifications FROM PUBLIC;
GRANT CONNECT ON DATABASE btp_notifications TO btp_notifications_user;

\c btp_notifications
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT ALL ON SCHEMA public TO btp_notifications_user;
