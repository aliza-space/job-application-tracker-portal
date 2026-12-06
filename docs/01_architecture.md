# System Architecture

> **Status:** Steps 1–6 implemented (Monorepo Foundation, Prisma Schema, NestJS Auth + Core APIs, BullMQ/Redis Reminder Worker + ICS + Mail, Complete Next.js 14 Frontend, Hardened Reminder Leases, and Contacts + Application-Contacts + Notes APIs/UI).

## 1. Overview
The **Job Application Tracker Portal** is an npm-workspaces TypeScript monorepo containing a Next.js 14 App Router frontend (`apps/web`), a NestJS REST API (`apps/api/src/main.ts`), an independent NestJS BullMQ worker (`apps/api/src/worker.ts`), a shared contract package (`packages/shared`), a reserved NLP workspace (`apps/nlp`), and Docker Compose infrastructure (`infra/docker-compose.yml`) for PostgreSQL 16 and Redis 7.

## 2. Architecture Diagram
```mermaid
flowchart LR
    Web["apps/web (Next.js 14 App Router + React Query + Recharts)"] -->|REST /api/v1 + Bearer JWT| API["apps/api (NestJS API - main.ts)"]
    Shared["packages/shared (@tracker/shared)"] --> Web
    Shared --> API
    API -->|Prisma ORM| DB["PostgreSQL 16 (Source of Truth)"]
    API -->|"@InjectQueue('reminders')"| Redis["Redis 7 + BullMQ"]
    Worker["apps/api/src/worker.ts (WorkerModule)"] -->|"@Processor('reminders')"| Redis
    Worker -->|Atomic Claim + Reconciliation| DB
    Worker -->|Nodemailer + ICS| SMTP["SMTP Provider (Configurable)"]
```

## 3. Technology Stack
| Layer | Technology / Library | Version | Purpose |
| :--- | :--- | :--- | :--- |
| Monorepo | npm workspaces | `>=10.0.0` | Unified dependency management and workspace scripts |
| Shared Types | `@tracker/shared` (TypeScript) | `^5.7.3` | Shared stage/outcome enums, transition rules, API response types |
| Frontend | Next.js (App Router), React, Tailwind CSS | `^14.2.28` / `^18.3.1` / `^3.4.17` | Full portal UI (`apps/web`) with dark mode & responsive shell |
| Frontend Data & UI | React Query, RHF, Zod, Recharts, Lucide | `^5.62.7` / `^7.54.2` / `^3.24.1` / `^2.15.0` | Typed API caching, schema-validated forms, analytics charts |
| Backend API | NestJS, Express, Helmet, Throttler | `^10.4.15` | Modular REST API under `/api/v1` |
| Auth & Crypto | Passport JWT, `@nestjs/jwt`, `argon2` | `^0.41.1` (argon2) | Stateless Bearer JWT auth + Argon2id password hashing |
| Queue & Cache | `@nestjs/bullmq`, `bullmq`, Redis 7 | `^11.0.2` / `^5.45.0` | Delayed reminder scheduling, exponential backoff retries |
| Notifications & Calendar | `nodemailer`, `ics` | `^6.10.0` / `^3.8.1` | Configurable SMTP delivery and UTC `.ics` calendar export |
| ORM & Database | Prisma ORM, PostgreSQL | `^6.5.0` / `postgres:16-alpine` | Relational schema, migrations, source-of-truth persistence |

## 4. Architectural Decisions
| Date | Decision | Rationale | Alternatives Considered |
| :--- | :--- | :--- | :--- |
| 2026-12-04 | Separate `PATCH /applications/:id` and `PATCH /applications/:id/stage` | Enforces `ALLOWED_STAGE_TRANSITIONS` and guarantees every stage mutation writes a `StageHistory` record inside a Prisma transaction. | Allowing `stage` directly in general `PATCH /applications/:id` |
| 2026-12-04 | Return `404 NotFoundException` on cross-user resource lookups | Prevents unauthorized access while avoiding resource ID enumeration across tenants. | Returning `403 Forbidden` |
| 2026-12-04 | Short-lived Bearer JWTs in `sessionStorage` + memory on frontend | Avoids `localStorage` persistence across browser restarts without inventing unimplemented refresh-token endpoints; HttpOnly cookies + refresh rotation remain a production requirement. | Storing JWT in `localStorage` |
| 2026-12-04 | Separate `src/worker.ts` NestJS application context (`WorkerModule`) | Isolates `@Processor('reminders')` from `AppModule` so worker execution scales independently and never double-registers across module imports. | Registering `ReminderProcessor` inside `AppModule` |
| 2026-12-04 | Separate lease fields (`reminderClaimedAt` + `reminderClaimToken`) and post-send `reminderSentAt` | Separates in-flight delivery lease from durable send acknowledgement; `reminderClaimToken` CAS prevents stale workers from clearing newer claims, and `REMINDER_CLAIM_LEASE_MS` prevents stuck claims on crash. | Overloading `reminderSentAt` for pre-send claims without ownership tokens |
| 2026-12-04 | Extend `Note` with nullable `applicationId`, `companyId`, and `title` (`companyNotes` relation on `Company`) | Reuses the existing `Note` model for both application-scoped and standalone/company-scoped notes while keeping `Company.notes` intact. | Creating a separate `CompanyNote` table |
| 2026-12-04 | Bind Docker Compose PostgreSQL/Redis ports to `127.0.0.1` only | Prevents database and queue ports from binding to `0.0.0.0` (LAN/public interfaces) during local development. | Binding default `0.0.0.0:5432` and `0.0.0.0:6379` |
