SHELL := /bin/bash
BACKEND_DIR := apps/backend
FRONTEND_DIR := apps/frontend
VENV := $(BACKEND_DIR)/venv
PYTHON := $(VENV)/bin/python
PIP := $(VENV)/bin/pip

.PHONY: install install-backend install-frontend install-hooks ci dev stop

install: install-backend install-frontend install-hooks

install-hooks:
	scripts/ci/install-git-hooks.sh

ci:
	scripts/ci/run-test-pipeline.sh

install-backend:
	python3 -m venv $(VENV)
	$(PIP) install --upgrade pip
	CMAKE_ARGS="-DCMAKE_PREFIX_PATH=$$(brew --prefix)" $(PIP) install -r $(BACKEND_DIR)/requirements.txt
	$(PIP) install "setuptools==69.5.1" packaging
	$(PIP) install -r $(BACKEND_DIR)/requirements-test.txt "ruff==0.14.14"

install-frontend:
	cd $(FRONTEND_DIR) && npm install

dev:
	brew services start redis 2>/dev/null || true
	cd $(BACKEND_DIR) && venv/bin/celery -A app.core.celery_app worker --loglevel=info -c 2 --beat --schedule /tmp/facematch-celerybeat-schedule > /tmp/face-match-celery.log 2>&1 &
	cd $(BACKEND_DIR) && venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 > /tmp/face-match-backend.log 2>&1 &
	cd $(FRONTEND_DIR) && npm run dev

stop:
	@for port in 8000 3000; do \
		pids=$$(lsof -ti tcp:$$port -sTCP:LISTEN); \
		[ -z "$$pids" ] || kill $$pids 2>/dev/null || true; \
	done
	pkill -f "[c]elery.*app.core.celery_app" 2>/dev/null || true
	brew services stop redis 2>/dev/null || true
	@echo "All services stopped."
