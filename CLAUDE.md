# CLAUDE.md

## Project Overview

**empreendAI** — AI agent for Brazilian micro-entrepreneurs (street vendors, autonomous sellers, small business owners).
Users interact in natural language; the agent understands, reasons, and executes financial tasks through tools.

**Portfolio goal:** demonstrate AI Engineering at a professional level for a Junior AI Engineer role.
Every decision must be explainable in a technical interview.

This is **not** a chatbot. It is an AI Agent that executes actions through tools.

---

## Project Philosophy

Keep it simple, modular, and explainable. This project must never become an ERP.

- Prefer the simpler solution that still follows engineering best practices
- Avoid unnecessary abstractions
- Every feature must be easy to demonstrate and explain
- Production-like quality without over-engineering

---

## Stack

| Layer          | Technology                              |
| -------------- | --------------------------------------- |
| Frontend       | Next.js · TypeScript · Tailwind CSS     |
| Streaming      | Vercel AI SDK (`useChat`)               |
| Backend        | Python · FastAPI                        |
| Agent          | LangGraph                               |
| Tool Protocol  | MCP (FastMCP)                           |
| LLM            | OpenAI GPT-4o                           |
| Database       | PostgreSQL · SQLAlchemy Async · Alembic |
| Infrastructure | Docker · Docker Compose                 |

---

## Architecture

```
Next.js (useChat)
    ↓ SSE
FastAPI
    ↓
LangGraph Agent
    ├── understand_intent
    ├── decide_tool
    ├── execute_tool
    ├── validate_result
    └── generate_response
    ↓ MCP client
FastMCP Server
    ├── register_transaction()
    ├── query_transactions()
    ├── calculate_metrics()
    └── generate_report()
    ↓
PostgreSQL
```

**Rule:** Business logic lives exclusively in MCP tools — never in prompts, never in agent nodes.

---

## AI Engineering Principles

LLM responsibilities: understand intent · select tool · generate response.

LLM must **never** calculate metrics, persist data, query the DB, or invent business rules.
Business logic belongs exclusively to MCP tools.

## Architecture & Code Principles

- Clean Architecture · SOLID · Repository Pattern · Dependency Injection · Separation of Concerns
- Avoid God Classes, giant files, and magic strings · prefer Enums over raw strings
- Keep functions small, responsibilities isolated, composition over inheritance

---

## Project Structure

```
/
├── backend/
│   ├── app/
│   │   ├── api/        # FastAPI routers
│   │   ├── agent/      # LangGraph graph, nodes, state
│   │   ├── mcp/        # FastMCP server and tools
│   │   ├── db/         # models, repositories, migrations
│   │   └── core/       # settings, logging, dependencies
│   └── tests/
│       ├── unit/       # no DB, no network — mock everything
│       └── integration/# dedicated test DB via Docker
├── frontend/
│   └── src/
│       ├── app/        # Next.js App Router pages
│       └── components/ # Chat UI components
├── infra/
│   └── docker-compose.yml
├── .env.example
└── CLAUDE.md
```

---

## Before Writing Any Code

1. Explain the solution and why it was chosen
2. List files that will be created or modified
3. Break the work into small, reviewable steps
4. Only then generate code — never hundreds of lines without planning

---

## Runtime Rules

**API:** REST conventions · Pydantic schemas · proper HTTP status codes · never expose ORM models · standardized error responses · validate all input.

**Logging:** structured logging only — never `print()`. Log: agent execution, tool selected, tool result, LLM latency, errors.

**Errors:** always log exceptions · return meaningful messages · hide internal stack traces · use custom exception classes.

**Security:** validate all user input (amounts, dates, categories, types) · never hardcode secrets · always use environment variables.

**Performance:** async everywhere · avoid unnecessary DB queries · reuse clients · never block the event loop.

---

## Git Workflow

Never commit directly to `main`.

```bash
git checkout -b feat/feature-name
git checkout -b fix/bug-name
git checkout -b refactor/module-name
git checkout -b chore/task-name
```

Commits must be small, atomic, and conventional:

```
feat: implement register_transaction MCP tool
fix: handle negative amounts in calculate_metrics
```

---

## Testing — TDD

**Red → Green → Refactor.** Write the test before the implementation.

```bash
cd backend && pytest -v
```

- **Unit:** no DB, no network — mock repositories
- **Integration:** real PostgreSQL container, isolated test DB

Every MCP tool must have unit tests. Every repository must have integration tests.

---

## Non-Negotiable Decisions

These must never change:

- Backend: **FastAPI** · Python · SQLAlchemy Async · Alembic
- Agent: **LangGraph** · tool protocol via **FastMCP**
- Frontend: **Next.js** · Vercel AI SDK
- Database: **PostgreSQL** · Docker required
- Code: **English only** · Conventional Commits
- Business logic: **MCP tools only** — never in prompts

---

## Environment Variables

```
OPENAI_API_KEY=
DATABASE_URL=postgresql+asyncpg://user:password@db:5432/agentdb
POSTGRES_USER=
POSTGRES_PASSWORD=
POSTGRES_DB=agentdb
MCP_SERVER_URL=http://mcp:8001
BACKEND_URL=http://localhost:8000
```

---

## Development Milestones

M0 · Setup & Docker — M1 · PostgreSQL + Alembic — M2 · MCP Server — M3 · LangGraph Agent — M4 · FastAPI — M5 · Next.js — M6 · Tests & Docs
