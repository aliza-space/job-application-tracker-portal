# System Architecture

> **Status:** Full-stack platform implemented and verified with Dockerized PostgreSQL 16 and Redis 7, NestJS REST API, isolated BullMQ reminder worker, Next.js 14 frontend, and GitHub repository integration.

## 1. Overview

The **Job Application Tracker Portal** is an npm-workspaces TypeScript monorepo composed of:

- **`apps/web`**: Next.js 14 App Router frontend with React 18, Tailwind CSS, TanStack React Query, React Hook Form, Zod, and Recharts.
- **`apps/api` (`src/main.ts`)**: NestJS 10 REST API under the global `/api/v1` prefix handling authentication, CRUD operations, transactional stage transitions, `.ics` generation, and queue scheduling.
- **`apps/api` (`src/worker.ts`)**: Standalone NestJS application context (`WorkerModule`) running `ReminderProcessor` and `RemindersReconciliationService` against Redis/BullMQ and PostgreSQL.
- **`packages/shared` (`@tracker/shared`)**: Single source of truth for application stages (10 stages), outcomes (5 outcomes), task priorities (4 levels), `ALLOWED_STAGE_TRANSITIONS`, and API pagination/envelope interfaces.
- **`apps/nlp`**: Intentionally unimplemented placeholder (`apps/nlp/README.md`) reserved for future NLP extensions.
- **`infra/docker-compose.yml`**: Localhost-bound (`127.0.0.1`) PostgreSQL 16 (`postgres:16-alpine`) and Redis 7 (`redis:7-alpine`) services.

## 2. Architecture Diagram

```mermaid
flowchart LR
    Web["apps/web (Next.js 14 App Router + React Query + Recharts)"] -->|REST /api/v1 + Bearer JWT| API["apps/api (NestJS API - main.ts)"]
    Shared["packages/shared (@tracker/shared)"] --> Web
    Shared --> API
    API -->|Prisma ORM| DB["PostgreSQL 16 (Source of Truth)"]
    API -->|"@InjectQueue('reminders')"| Redis["Redis 7 + BullMQ"]
    Worker["apps/api/src/worker.ts (WorkerModule)"] -->|"@Processor('reminders')"| Redis
    Worker -->|Atomic Lease Claim + Reconciliation| DB
    Worker -->|Nodemailer + ICS| SMTP["SMTP Provider (Configurable)"]
```

## 3. Verified Technology Stack

| Layer | Technology / Library | Version | Purpose |
| :--- | :--- | :--- | :--- |
| Monorepo | npm workspaces | `>=10.0.0` | Unified dependency tree and root orchestration scripts |
| Shared Contracts | `@tracker/shared` (TypeScript) | `^5.7.3` | 10-stage workflow rules, outcomes, task priorities, response interfaces |
| Frontend | Next.js (App Router), React, Tailwind CSS | `^14.2.28` / `^18.3.1` / `^3.4.17` | Responsive portal UI (`apps/web`) with dark-mode contrast styling |
| Frontend Data & UI | React Query, RHF, Zod, Recharts, Lucide | `^5.62.7` / `^7.54.2` / `^3.24.1` / `^2.15.0` | Typed query caching, form validation, stage/trend charts |
| Backend API | NestJS, Express, Helmet, Throttler | `^10.4.15` | Global `/api/v1` REST API, DTO validation, CORS, rate limiting |
| Auth & Security | Argon2id (`argon2`), Passport JWT, `@nestjs/jwt` | `^0.41.1` / `^4.0.1` | Password hashing and stateless Bearer JWT verification |
| Queue & Cache | `@nestjs/bullmq`, `bullmq`, Redis 7 | `^11.0.2` / `^5.45.0` | Delayed reminder jobs (30 min before due time) + exponential backoff |
| Email & Calendar | `nodemailer`, `ics` | `^6.10.0` / `^3.8.1` | Configurable SMTP reminders and RFC 5545 UTC `.ics` downloads |
| ORM & Database | Prisma ORM, PostgreSQL | `^6.5.0` / `postgres:16-alpine` | Relational schema (`9` models), versioned SQL migrations, CAS updates |
| Automated Testing | Jest, Supertest, Vitest, Testing Library | `^29.7.0` / `^2.1.8` | API unit, HTTP E2E, live PostgreSQL integration, and UI tests |

## 4. Key Architectural Decisions

| Decision | Why It Was Chosen | Alternative Rejected |
| :--- | :--- | :--- |
| Separate `PATCH /applications/:id` and `PATCH /applications/:id/stage` | Enforces `ALLOWED_STAGE_TRANSITIONS` from `@tracker/shared` and atomically creates a `StageHistory` audit row inside a Prisma transaction. | Allowing arbitrary `stage` overwrites on general application updates. |
| Return `404 NotFoundException` on cross-user lookups | Prevents ID enumeration while enforcing strict `userId` tenant isolation. | Returning `403 Forbidden`, which leaks whether an ID exists for another user. |
| Bearer JWT in memory + `sessionStorage` on frontend | Avoids cross-session `localStorage` persistence while matching the implemented `/auth/login` token response without unimplemented refresh-cookie endpoints. | Persistent `localStorage` tokens or inventing unbacked refresh-cookie routes. |
| Dedicated `src/worker.ts` entrypoint (`WorkerModule`) | Isolates BullMQ consumers (`@Processor('reminders')`) from the HTTP server so worker scaling and lifecycle remain independent. | Registering queue consumers inside the HTTP `AppModule`. |
| Separate `reminderClaimedAt` + `reminderClaimToken` from `reminderSentAt` | Prevents overloading `reminderSentAt` before SMTP send completes, enforces compare-and-swap (CAS) lease ownership across workers, and supports lease-expiry crash recovery (`REMINDER_CLAIM_LEASE_MS=300000`). | Marking `reminderSentAt` before sending email or using un-tokenized locks. |
| Curated presets resolved to real `Company` records (`resolveSelectedCompanyId`) | Lets users select Indian product/service companies or type custom names while still storing real relational `Company` rows in PostgreSQL (reusing existing case-insensitive matches). | Storing plain-text company strings on `Application` or faking static IDs. |
| Require `POSTGRES_PASSWORD` in `.env` and bind Docker ports to `127.0.0.1` | Eliminates hardcoded fallback passwords in `infra/docker-compose.yml` and avoids exposing Postgres (`5432`) / Redis (`6379`) on LAN interfaces. | Default `0.0.0.0` bindings or hardcoded dev password fallbacks. |
