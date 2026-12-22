# Optional: keep tools and caches on an external disk. Write the path of a settings file in local.mk
# (Git ignores it), for example:  STORAGE_ENV := /Volumes/MyDisk/fraudshield-env.sh
-include local.mk
ifneq ($(and $(STORAGE_ENV),$(if $(STORAGE_LOADED),,first)),)

# First run: load the settings, then run make again with them. If the disk is missing, stop here.
ifeq ($(wildcard $(STORAGE_ENV)),)
$(error The external disk is not connected: $(STORAGE_ENV) is missing. Connect it and try again)
endif
GOALS := $(or $(MAKECMDGOALS),help)
.PHONY: $(GOALS)
$(GOALS):
	@. "$(STORAGE_ENV)" && $(MAKE) --no-print-directory STORAGE_LOADED=yes $@

else

# Works with both the "docker compose" plugin and the separate "docker-compose" command.
export COMPOSE := $(shell docker compose version >/dev/null 2>&1 && echo "docker compose" || echo "docker-compose")
API_PORT = $(shell sed -n 's/^API_PORT=//p' .env)

.PHONY: help up down logs env smoke test test-unit
help: ## Show the commands
	@grep -hE '^[a-z-]+:.*##' $(MAKEFILE_LIST) | sed -E 's/:.*## /\t/' | expand -t 14

up: env ## Start everything and wait until it is healthy
	$(COMPOSE) up --build --detach --wait
	@curl --fail --silent --show-error http://127.0.0.1:$(API_PORT)/actuator/health && echo

down: ## Stop everything and keep the data
	$(COMPOSE) down

logs: ## Follow the logs
	$(COMPOSE) logs --follow

env:
	@python3 scripts/make_env.py

smoke: ## Write to and read from PostgreSQL, Redis and Kafka
	@scripts/smoke.sh

test-unit: ## Fast tests, no Docker needed
	python3 -m unittest discover -s tests
	./mvnw -B -ntp test

test: ## All tests, with real containers
	python3 -m unittest discover -s tests
	./mvnw -B -ntp verify

endif
