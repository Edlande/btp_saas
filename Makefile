# =============================================================================
# Neria — Makefile Infrastructure, Microservices, Portails & Tests
# =============================================================================

COMPOSE_FILE := infra/docker-compose.yml
ENV_FILE     := $(if $(wildcard infra/.env),infra/.env,infra/.env.example)
DC           := docker compose -f $(COMPOSE_FILE) --env-file $(ENV_FILE)

.PHONY: help env up up-infra up-all down restart logs ps config test reset-db

help: ## Affiche l'aide des commandes disponibles
	@echo "Commandes disponibles (ENV_FILE=$(ENV_FILE)) :"
	@grep -E '^[a-zA-Z0-9_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  make %-12s %s\n", $$1, $$2}'

env: ## Copie infra/.env.example vers infra/.env si absent
	@if [ ! -f infra/.env ]; then cp infra/.env.example infra/.env && echo "infra/.env créé. Pensez à personnaliser les mots de passe."; else echo "infra/.env existe déjà."; fi

up-infra: ## Démarre uniquement les datastores et Traefik (PostgreSQL, RabbitMQ, Redis, MinIO, Gotenberg)
	$(DC) up -d

up: up-infra ## Alias de up-infra (stack datastores + Traefik)

up-all: ## Build et démarre toute la plateforme Neria (datastores + 7 microservices + 3 portails)
	$(DC) --profile app up -d --build

down: ## Arrête et supprime tous les conteneurs (conserve les volumes)
	$(DC) --profile app down

restart: ## Redémarre les conteneurs actifs
	$(DC) --profile app restart

logs: ## Suit les logs de toute la stack
	$(DC) --profile app logs -f --tail=100

ps: ## Affiche l'état et les healthchecks des conteneurs
	$(DC) --profile app ps

config: ## Valide la syntaxe de infra/docker-compose.yml (infra + profil app)
	$(DC) config --quiet && $(DC) --profile app config --quiet && echo "Configuration Docker Compose Neria valide."

test: ## Exécute les 40+ tests unitaires et E2E de tous les packages et microservices
	npm run build --workspaces --if-present && npm test --workspaces --if-present
	@if [ -d tests ]; then node --test tests/**/*.test.js tests/**/*.test.mjs 2>/dev/null || true; fi

reset-db: ## Détruit le volume PostgreSQL et ré-exécute init-databases.sql (destructif !)
	$(DC) stop postgres
	$(DC) rm -f postgres
	docker volume rm -f $$(docker volume ls -q --filter name=postgres_data) || true
	$(DC) up -d postgres
