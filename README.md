# QueueFlow

**QueueFlow** is a production-oriented, multi-tenant virtual queue and service orchestration platform built for colleges, service centers, salons, events, and administrative operations.

> **Project Status**: Phase 0 (Architecture Validation, Planning & Foundational Documentation) complete. Application implementation proceeds phase-by-phase per [`docs/ROADMAP.md`](docs/ROADMAP.md).

## Core Principles

- **PostgreSQL as Single Source of Truth**: Authoritative queue state, opaque hashed sessions, transactional outbox events, atomic rate-limit buckets, and `pg-boss` background jobs all run on PostgreSQL without requiring Redis.
- **No Mandatory External Auth/Messaging**: Guests join via QR code with opaque session tokens (no phone/OTP/email required). Staff authenticate via Argon2id local credentials or optional Google OIDC, with hashed single-use recovery codes and single-use invitations.
- **Transaction-Safe Concurrency**: Strict FIFO claims use deterministic row-level lock ordering (`counter` → `queue` → `ticket`), partial unique indexes, optimistic versioning, and transactional idempotency keys.
- **Deterministic Adaptive ETA**: Non-ML waiting time estimation combines EWMA service duration tracking (`alpha = 0.2`) with an $O(C + N \log C)$ min-heap counter availability simulation.
- **Reliable Real-Time Delivery**: Transactional outbox + Socket.IO authorized rooms + client deduplication, version checks, REST snapshot recovery, and jittered polling fallback.

## Technology Stack

| Layer             | Technology                                                                                                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Monorepo**      | pnpm workspaces                                                                                                                                                                        |
| **Frontend**      | React 19, Vite 8, TypeScript, Tailwind CSS 4, shadcn/ui, TanStack Query, React Router 7, React Hook Form + Zod, Recharts, Socket.IO Client, PWA                                        |
| **Backend**       | Node.js 24, Express 5, TypeScript, Prisma 7 (`@prisma/adapter-pg`), Parameterized Raw SQL, Socket.IO 4, `pg-boss` 12, Zod 4, Argon2id, Google Auth Library, Pino, OpenAPI, `lru-cache` |
| **Testing & Ops** | Vitest, Supertest, Playwright, k6, Docker, Docker Compose, GitHub Actions, ESLint, Prettier                                                                                            |

## Target Repository Structure

```text
queueflow/
├── apps/
│   ├── web/                  # React + Vite + Tailwind PWA frontend
│   └── api/                  # Express + Socket.IO + pg-boss modular monolith
│       ├── prisma/           # Schema, SQL migrations, seed scripts
│       └── src/
│           ├── config/       # Typed env validation & runtime config
│           ├── middleware/   # Auth, RBAC, tenant scope, CSRF, rate limit, errors
│           ├── infrastructure/ # DB pool/Prisma, LRU cache, Socket.IO, pg-boss, optional email
│           ├── shared/       # Shared backend errors, transaction helpers, logger
│           ├── modules/      # Domain modules (routes, controller, service, repo, schema, tests)
│           └── workers/      # pg-boss job handlers & outbox dispatcher
├── packages/
│   └── shared-types/         # Shared TypeScript contracts, enums, API DTOs
├── tests/
│   ├── integration/          # Real PostgreSQL & concurrency integration tests
│   ├── e2e/                  # Playwright end-to-end workflows
│   └── load/                 # k6 HTTP + WebSocket load scenarios
├── docs/                     # Architecture, database, API, security, roadmap & status
├── .github/workflows/        # CI pipeline
├── docker-compose.yml        # Local PostgreSQL, API, worker & web stack
├── pnpm-workspace.yaml
├── package.json
├── .env.example
└── AGENTS.md
```

## Documentation Index

- [`AGENTS.md`](AGENTS.md) — Permanent engineering constraints and invariants
- [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md) — Current phase status, environment findings, verification log
- [`docs/ROADMAP.md`](docs/ROADMAP.md) — Phase 0–9 implementation plan and exit gates
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — High-level architecture, module boundaries, sequence & lifecycle diagrams
- [`docs/DATABASE.md`](docs/DATABASE.md) — PostgreSQL ERD, constraints, partial indexes, locking strategy
- [`docs/API.md`](docs/API.md) — REST `/api/v1` contract, error format, idempotency, OpenAPI strategy
- [`docs/SECURITY.md`](docs/SECURITY.md) — Auth, RBAC, tenancy, CSRF, rate limiting, data minimization
- [`docs/TESTING.md`](docs/TESTING.md) — Test matrix, concurrency tests, k6 benchmark targets
- [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) — Local Docker/PostgreSQL setup, health checks, observability
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — Architecture Decision Records (ADRs)
