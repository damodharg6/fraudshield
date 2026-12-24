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
port = $(or $(shell sed -n 's/^$(1)_PORT=//p' .env),$(2))

TRAIN_STEPS := rules baseline lightgbm transformer mix certainty seeds
PYTHON_ML = cd ai && uv run -q python -m

.PHONY: help up monitoring down reset demo logs env smoke e2e load test test-unit test-ml check-ml web test-web data train export timing history results
help: ## Show the commands
	@grep -hE '^[a-z-]+:.*##' $(MAKEFILE_LIST) | sed -E 's/:.*## /\t/' | expand -t 14

up: env ## Start everything and wait until it is healthy
	@# One Java service first. The second one then reuses its downloads.
	$(COMPOSE) build payment-api
	$(COMPOSE) up --build --detach --wait
	@echo "Ready. Open the review desk: http://127.0.0.1:$(call port,WEB,8022)"
	@echo "Payments go to http://127.0.0.1:$(call port,API,8020)/payments. \"make demo\" sends some."

monitoring: env ## Start Prometheus and Grafana too
	$(COMPOSE) --profile monitoring up --detach --wait
	@echo "Open the dashboard: http://127.0.0.1:$(call port,GRAFANA,3005)"

down: ## Stop everything and keep the data
	$(COMPOSE) --profile monitoring down

reset: ## Stop everything and DELETE its data (simulated payments and decisions)
	$(COMPOSE) --profile monitoring down --volumes

demo: ## Send the sample payments, so the review desk has work
	python3 operations/scripts/sample.py

logs: ## Follow the logs
	$(COMPOSE) logs --follow

env:
	@python3 operations/scripts/make_env.py

smoke: ## Write to and read from PostgreSQL, Redis and Kafka
	@operations/scripts/smoke.sh

e2e: ## Send the sample through the running system and compare every score with training
	python3 operations/scripts/e2e.py

load: ## Measure the speed, then stop one part after the other (about 6 minutes)
	python3 operations/scripts/load.py
	@$(MAKE) --no-print-directory results

test-unit: ## Fast tests, no Docker needed
	python3 -m unittest discover -s operations/tests
	cd backend && ./mvnw -B -ntp test

test-ml: ## Tests of the data, features and models
	cd ai && uv run -q pytest -q

check-ml: ## Style and types of the Python code
	cd ai && uv run -q ruff check . && uv run -q ruff format --check . && uv run -q mypy

web: ## Install the packages of the website
	cd frontend && npm ci --no-fund --no-audit

test-web: ## Types, style and tests of the website
	cd frontend && npm run check && npm test

data: ## Make the simulated payments (about 5 minutes)
	$(PYTHON_ML) fraud_model.generate

train: ## Train and compare all models (about 7 minutes)
	@for step in $(TRAIN_STEPS); do (cd ai && uv run -q python -m fraud_model.train $$step) || exit 1; done

export: ## Write the files for the live service and measure them
	$(PYTHON_ML) fraud_model.export
	$(PYTHON_ML) fraud_model.report
	$(PYTHON_ML) fraud_model.for_browser
	$(PYTHON_ML) fraud_model.practice
	@$(MAKE) --no-print-directory results

timing: ## Measure how long one score takes
	$(PYTHON_ML) fraud_model.timing
	@$(MAKE) --no-print-directory results

history: ## Train the transformer with shorter card histories (about 9 minutes, after "make train")
	$(PYTHON_ML) fraud_model.train history
	@$(MAKE) --no-print-directory results

results: ## Write docs/results.md and the numbers of the paper from the measured files
	python3 operations/scripts/write_results.py
	python3 docs/paper/numbers.py

test: ## All tests, with real containers
	python3 -m unittest discover -s operations/tests
	cd backend && ./mvnw -B -ntp -T 2 verify

endif
