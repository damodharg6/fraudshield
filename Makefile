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
DECISION_PORT = $(shell sed -n 's/^DECISION_PORT=//p' .env)

TRAIN_STEPS := rules baseline lightgbm transformer mix certainty seeds
PYTHON_ML = cd ml && uv run -q python -m

.PHONY: help up down reset demo logs env smoke e2e test test-unit test-ml check-ml data train export results
help: ## Show the commands
	@grep -hE '^[a-z-]+:.*##' $(MAKEFILE_LIST) | sed -E 's/:.*## /\t/' | expand -t 14

up: env ## Start everything and wait until it is healthy
	@# One Java service first. The second one then reuses its downloads.
	$(COMPOSE) build payment-api
	$(COMPOSE) up --build --detach --wait
	@echo "Ready: http://127.0.0.1:$(or $(API_PORT),8020) takes payments, http://127.0.0.1:$(or $(DECISION_PORT),8021) shows decisions"

down: ## Stop everything and keep the data
	$(COMPOSE) down

reset: ## Stop everything and DELETE its data (simulated payments and decisions)
	$(COMPOSE) down --volumes

demo: ## Send the sample payments, so the review desk has work
	python3 scripts/sample.py

logs: ## Follow the logs
	$(COMPOSE) logs --follow

env:
	@python3 scripts/make_env.py

smoke: ## Write to and read from PostgreSQL, Redis and Kafka
	@scripts/smoke.sh

e2e: ## Send the sample through the running system and compare every score with training
	python3 scripts/e2e.py

test-unit: ## Fast tests, no Docker needed
	python3 -m unittest discover -s tests
	./mvnw -B -ntp test

test-ml: ## Tests of the data, features and models
	cd ml && uv run -q pytest -q

check-ml: ## Style and types of the Python code
	cd ml && uv run -q ruff check . && uv run -q ruff format --check . && uv run -q mypy

data: ## Make the simulated payments (about 5 minutes)
	$(PYTHON_ML) fraud_model.generate

train: ## Train and compare all models (about 7 minutes)
	@for step in $(TRAIN_STEPS); do (cd ml && uv run -q python -m fraud_model.train $$step) || exit 1; done

export: ## Write the files for the live service and measure them
	$(PYTHON_ML) fraud_model.export
	$(PYTHON_ML) fraud_model.report
	$(PYTHON_ML) fraud_model.for_browser
	$(PYTHON_ML) fraud_model.practice
	@$(MAKE) --no-print-directory results

results: ## Write docs/results.md from the measured files
	python3 scripts/write_results.py

test: ## All tests, with real containers
	python3 -m unittest discover -s tests
	./mvnw -B -ntp -T 2 verify

endif
