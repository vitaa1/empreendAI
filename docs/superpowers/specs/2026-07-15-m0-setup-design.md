# M0 — Project Setup & Infrastructure

**Date:** 2026-07-15
**Milestone:** M0 — Setup & Docker
**Approach:** Direct file-by-file creation (no scaffold scripts, no framework CLIs)

---

## Goal

Create the complete monorepo directory tree for empreendAI with all required placeholders, a `.gitignore` covering Python/Node/secrets, and a minimal `README.md`. No business logic, no dependencies installed, no Docker Compose yet.

---

## Directory Structure

```
/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── api/          __init__.py
│   │   ├── agent/        __init__.py
│   │   ├── mcp/          __init__.py
│   │   ├── db/           __init__.py
│   │   └── core/         __init__.py
│   └── tests/
│       ├── __init__.py
│       ├── unit/         __init__.py
│       └── integration/  __init__.py
├── frontend/
│   └── src/
│       ├── app/          .gitkeep
│       └── components/   .gitkeep
├── infra/                .gitkeep
├── .env.example
├── .gitignore
├── README.md
└── CLAUDE.md             (already exists)
```

### Placeholder rules

- **Python packages** (`backend/app/**`, `backend/tests/**`): empty `__init__.py`. Required for pytest module isolation, mypy, and absolute imports (`from app.db.models import X`).
- **Non-Python directories** (`frontend/src/app/`, `frontend/src/components/`, `infra/`): `.gitkeep` so git tracks the empty directory.
- **Frontend**: structure only — `create-next-app` runs in M5 when frontend implementation begins.

---

## Files

### `.gitignore`

Covers three categories:

```
# Python
__pycache__/
*.pyc
*.pyo
.venv/
*.egg-info/
.pytest_cache/
.mypy_cache/

# Node
node_modules/
.next/
dist/
build/

# Secrets
.env
.env.local
.env.*.local
```

### `.env.example`

Mirrors variables documented in `CLAUDE.md` exactly, with empty values:

```
OPENAI_API_KEY=
DATABASE_URL=postgresql+asyncpg://user:password@db:5432/agentdb
POSTGRES_USER=
POSTGRES_PASSWORD=
POSTGRES_DB=agentdb
MCP_SERVER_URL=http://mcp:8001
BACKEND_URL=http://localhost:8000
```

### `README.md`

```markdown
# empreendAI

AI agent for Brazilian micro-entrepreneurs that understands natural language and executes financial tasks through tools.
```

---

## Acceptance Criteria

- [ ] All 12 directories exist
- [ ] All 9 Python packages have `__init__.py`
- [ ] All 3 non-Python empty dirs have `.gitkeep`
- [ ] `.gitignore` covers Python, Node, and `.env`
- [ ] `.env.example` matches variables in `CLAUDE.md`
- [ ] `README.md` has title and one-line description
- [ ] No business logic, no installed dependencies

---

## Out of Scope

- Docker Compose (M0 follow-up or separate milestone step)
- `pyproject.toml` / `requirements.txt` (M1)
- `package.json` / `tsconfig.json` (M5)
- Any application code
