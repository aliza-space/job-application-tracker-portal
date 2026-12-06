# Job Application Tracker Portal

A full-stack monorepo application for managing end-to-end job search pipelines, company directories, recruiter contacts, interview notes, and automated email task reminders. Built with Next.js 14, NestJS, Prisma ORM, PostgreSQL, Redis, and BullMQ.

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Key Capabilities](#key-capabilities)
3. [Screenshots](#screenshots)
4. [Architecture and Tech Stack](#architecture-and-tech-stack)
5. [Database Models](#database-models)
6. [API Surface](#api-surface)
7. [Repository Structure](#repository-structure)
8. [Local Setup and Running](#local-setup-and-running)
9. [Environment Configuration](#environment-configuration)
10. [Testing and Verification](#testing-and-verification)
11. [Security Practices](#security-practices)
12. [Additional Documentation](#additional-documentation)

---

## Project Overview

Job search workflows often fragment across spreadsheets, calendars, and scattered notes. The Job Application Tracker Portal unifies the entire application lifecycle inside a single multi-tier web platform:

- **For Candidates and Operators:** Track every role from initial discovery through offer or closure, maintain structured company and contact records, record interview notes, monitor pipeline analytics, and receive timely reminder emails with calendar invites (`.ics`).
- **For Engineering Teams and Managers:** Clean TypeScript monorepo separating frontend presentation (`apps/web`), transactional REST APIs (`apps/api`), background job processing (`apps/api` worker entrypoint), and shared domain contracts (`packages/shared`), backed by PostgreSQL migrations and Redis/BullMQ queues.

---

## Key Capabilities

- **User Authentication and Data Isolation:** Registration and login powered by Argon2id password hashing, JWT Bearer authentication, request rate throttling on auth endpoints, and strict per-user ownership validation across all resources.
- **Application Lifecycle and Kanban Board:** Manage applications across 10 stages (`SAVED`, `APPLIED`, `OA`, `SCREEN`, `TECH`, `HM`, `OFFER`, `REJECT`, `WITHDRAWN`, `ACCEPTED`) and 5 outcomes (`ACTIVE`, `REJECTED`, `WITHDRAWN`, `NO_RESPONSE`, `ACCEPTED`). Includes stage transition auditing via `StageHistory`, full search/filtering/sorting, and pagination.
- **Company Directory with Presets and Custom Entry:** Maintain target company profiles with pre-populated Indian product-based and service-based company presets plus manual custom company creation directly inside application and contact forms.
- **Contacts and Application Linking:** Store recruiter and hiring manager profiles associated with companies and link multiple contacts to specific applications with custom relationship labels.
- **Interview and Research Notes:** Attach structured notes directly to job applications or companies.
- **Tasks, Calendar Export, and Crash-Safe Reminders:** Create tasks with due dates and priority levels (`LOW`, `MEDIUM`, `HIGH`, `URGENT`), download standard `.ics` calendar files, and schedule automated SMTP reminder emails processed asynchronously by a dedicated BullMQ worker using lease-based atomic database claims and periodic reconciliation.
- **Pipeline Analytics:** Visualize application volume, stage distribution, and outcome metrics in the web portal.

---

## Screenshots

All application screenshots are stored in the [`images/`](./images) directory:

### Sign In Screen
![Sign In Screen](images/Web%20Interface/Interface%201.png)

### Dashboard Overview
![Dashboard Overview](images/Web%20Interface/Interface%202.png)

### Applications Table and Filters
![Applications Table and Filters](images/Web%20Interface/Interface%203.png)

### New Application Form with Company Presets
![New Application Form](images/Web%20Interface/Interface%208.png)

### Kanban Pipeline Board
![Kanban Pipeline Board](images/Web%20Interface/Interface%204.png)

### Tasks, Reminders, and ICS Calendar Export
![Tasks and Reminders](images/Web%20Interface/Interface%205.png)

### Companies Directory
![Companies Directory](images/Web%20Interface/Interface%206.png)

### Pipeline Analytics
![Pipeline Analytics](images/Web%20Interface/Interface%207.png)

### GitHub Repository Overview
![GitHub Repository Overview](images/Github%20screenshot/Github%20screenshot.png)

---

## Architecture and Tech Stack

```text
+--------------------------+        HTTP + JSON (/api/v1)        +---------------------------+
|      apps/web            | <---------------------------------> |         apps/api          |
|  Next.js 14 App Router   |     Bearer JWT + React Query        |    NestJS REST API        |
|  Tailwind CSS + Recharts |                                     |  Prisma ORM + Validation  |
+--------------------------+                                     +-------------+-------------+
                                                                               |
                                                        +----------------------+----------------------+
                                                        |                                             |
                                                        v                                             v
                                          +-------------+-------------+                 +-------------+-------------+
                                          |       PostgreSQL 16       |                 |          Redis 7          |
                                          |  Primary Relational Store |                 |     BullMQ Job Queue      |
                                          +-------------+-------------+                 +-------------+-------------+
                                                        ^                                             ^
                                                        |                                             |
                                                        +----------------------+----------------------+
                                                                               |
                                                                 +-------------+-------------+
                                                                 |      apps/api Worker      |
                                                                 |    src/worker.ts          |
                                                                 |  ReminderProcessor +      |
                                                                 |  Reconciliation + SMTP    |
                                                                 +---------------------------+
```

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| Frontend | Next.js 14 (App Router), TypeScript, Tailwind CSS | Responsive SaaS UI, Kanban board, forms, and dashboards |
| Forms and State | React Hook Form, Zod, TanStack React Query | Schema-validated forms and API cache synchronization |
| Charts and Icons | Recharts, Lucide React | Pipeline visualizations and UI iconography |
| Backend API | NestJS 10, TypeScript, class-validator, Helmet | Modular REST API (`/api/v1`), DTO validation, CORS, security headers |
| Authentication | Argon2id, Passport JWT, NestJS Throttler | Password hashing, stateless Bearer tokens, auth rate limiting |
| Database and ORM | PostgreSQL 16, Prisma ORM 6 | Relational persistence and versioned SQL migrations |
| Queue and Worker | Redis 7, BullMQ 5 | Asynchronous reminder job scheduling and retry handling |
| Email and Calendar | Nodemailer, `ics` | Reminder email dispatch and `.ics` calendar file generation |
| Shared Package | `@tracker/shared` | Shared enums, stage transition rules, and DTO/API interfaces |
| Testing | Jest, Supertest, Vitest, React Testing Library | Unit, HTTP E2E, live PostgreSQL integration, and UI tests |

---

## Database Models

Defined in `apps/api/prisma/schema.prisma`:

- **User:** Account identity, Argon2id `passwordHash`, and ownership root for all user records.
- **Company:** Company metadata (`name`, `website`, `industry`, `location`, `notes`) scoped uniquely per user.
- **Application:** Role title, posting link, location, salary range, currency, description, `stage`, `outcome`, and timestamps.
- **StageHistory:** Audit history recording stage transitions (`fromStage`, `toStage`, `changedAt`, optional note).
- **Contact:** Contact directory entries (`name`, `email`, `phone`, `roleTitle`, `linkedinUrl`) optionally tied to a company.
- **ApplicationContact:** Many-to-many join linking applications and contacts with a `relationship` label.
- **Task:** Action items and deadlines (`title`, `dueAt`, `priority`, `done`, optional `reminderAt`) plus atomic worker claim fields (`reminderSentAt`, `reminderClaimedAt`, `reminderClaimToken`, `reminderSyncPending`).
- **Note:** Rich research or interview notes linked to an application and/or company.
- **Document:** Schema model reserved for future file attachment support (API endpoints not yet implemented).

---

## API Surface

All backend endpoints are served under the `/api/v1` global prefix (`http://localhost:3001/api/v1` in local development):

| Prefix | Responsibilities |
| :--- | :--- |
| `/health` | Service health check |
| `/auth` | User registration, login, and authenticated profile (`/auth/me`) |
| `/applications` | CRUD, search/filtering/sorting, stage transitions, and application-contact linking |
| `/companies` | Company directory CRUD and filtering |
| `/contacts` | Contact directory CRUD and company filtering |
| `/tasks` | Task CRUD, completion toggling, reminder scheduling, and `.ics` calendar export |
| `/notes` | Notes CRUD filtered by application or company |

---

## Repository Structure

```text
.
|-- apps/
|   |-- api/                # NestJS REST API, Prisma schema & migrations, BullMQ worker
|   |-- web/                # Next.js 14 App Router frontend application
|   `-- nlp/                # Reserved placeholder for future NLP microservice
|-- docs/                   # Architecture, data flow, module specs, and execution logs
|-- images/                 # Project screenshots referenced by this README
|-- infra/
|   `-- docker-compose.yml  # Localhost-bound PostgreSQL 16 and Redis 7 containers
|-- packages/
|   `-- shared/             # Shared TypeScript types, enums, and transition maps
|-- .env.example            # Root environment template (Docker + monorepo configuration)
|-- .gitignore              # Git ignore rules for secrets, builds, caches, and dependencies
`-- package.json            # NPM workspace scripts
```

---

## Local Setup and Running

### Prerequisites

- **Node.js** `>= 20.0.0` and **npm** `>= 10.0.0`
- **Docker Desktop / Docker Engine** with Docker Compose (or locally installed PostgreSQL 16 and Redis 7)
- Optional SMTP server (such as Mailpit or MailHog) if testing live email delivery

### Step-by-Step Installation

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Create local environment files from templates:**
   - Copy `.env.example` to `.env`
   - Copy `apps/api/.env.example` to `apps/api/.env`
   - Copy `apps/web/.env.example` to `apps/web/.env.local`

   Update `POSTGRES_PASSWORD`, `DATABASE_URL`, and `JWT_SECRET` in `.env` and `apps/api/.env` with strong local values. Never commit `.env` files to Git.

3. **Start PostgreSQL and Redis via Docker Compose:**
   ```bash
   npm run docker:up
   ```
   Wait until both containers (`job-tracker-postgres` and `job-tracker-redis`) report healthy status.

4. **Generate Prisma Client and apply database migrations:**
   ```bash
   npm run prisma:generate
   npx --workspace=apps/api prisma migrate deploy
   npx --workspace=apps/api prisma migrate status
   ```

5. **Build all workspaces:**
   ```bash
   npm run build
   ```

6. **Start the services in three separate terminals:**
   ```bash
   # Terminal 1: NestJS REST API (http://localhost:3001/api/v1)
   npm run dev:api

   # Terminal 2: BullMQ Reminder Worker
   npm run dev:worker

   # Terminal 3: Next.js Web Portal (http://localhost:3000)
   npm run dev:web
   ```

   To stop the Docker containers later without deleting database volumes:
   ```bash
   npm run docker:down
   ```

---

## Environment Configuration

All environment variables are documented in `.env.example`, `apps/api/.env.example`, and `apps/web/.env.example`:

| Variable | Location | Description |
| :--- | :--- | :--- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` | `.env` | PostgreSQL container credentials and port (bound to `127.0.0.1`) |
| `DATABASE_URL` | `.env`, `apps/api/.env` | PostgreSQL connection string used by Prisma |
| `PORT`, `NODE_ENV`, `FRONTEND_URL` | `.env`, `apps/api/.env` | NestJS port (`3001`), runtime mode, and allowed CORS origin |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | `.env`, `apps/api/.env` | JWT signing secret (minimum 32 random chars recommended) and token expiry |
| `AUTH_THROTTLE_TTL_MS`, `AUTH_THROTTLE_LIMIT` | `.env`, `apps/api/.env` | Auth rate-limiting window and max attempts |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` | `.env`, `apps/api/.env` | Redis connection settings for BullMQ queues |
| `REMINDER_RECONCILE_INTERVAL_MS`, `REMINDER_CLAIM_LEASE_MS` | `.env`, `apps/api/.env` | Worker reconciliation interval and crash-recovery claim lease duration |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | `.env`, `apps/api/.env` | Optional SMTP relay configuration for task reminder emails |
| `NEXT_PUBLIC_API_URL` | `.env`, `apps/web/.env.local` | Backend API base URL consumed by the Next.js frontend |

---

## Testing and Verification

Run automated test suites and static checks across workspaces:

| Command | Scope | External Services Required |
| :--- | :--- | :--- |
| `npm run test:api` | Backend unit tests (services, worker claims, auth, mail) | None (mocked dependencies) |
| `npm run test:api:e2e` | Backend HTTP acceptance tests across API modules | None (in-memory mocks) |
| `npm --workspace=apps/api run test:pg` | Live PostgreSQL atomic claim and lease integration tests | Running PostgreSQL + applied migrations |
| `npm run test:web` | Frontend Vitest + React Testing Library integration tests | None (mocked `fetch`) |
| `npm --workspace=apps/api run typecheck` | NestJS TypeScript check | None |
| `npm --workspace=apps/web run typecheck` | Next.js TypeScript check | None |
| `npm run prisma:validate` | Prisma schema validation | None |

---

## Security Practices

- **No Committed Secrets:** Local `.env` and `.env.local` files are excluded via `.gitignore`. Only sanitized `.env.example` templates are tracked in version control.
- **Required Infrastructure Password:** `infra/docker-compose.yml` requires `POSTGRES_PASSWORD` from `.env` rather than embedding a hardcoded fallback password.
- **Localhost Service Binding:** Docker Compose binds PostgreSQL (`5432`) and Redis (`6379`) strictly to `127.0.0.1`.
- **Application Hardening:** Uses Argon2id password hashing, JWT verification guards, `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`), Helmet headers, strict resource ownership filters, and throttled authentication endpoints.

---

## Additional Documentation

Detailed engineering documentation lives in [`docs/`](./docs/README.md):

- [Architecture Overview](./docs/01_architecture.md)
- [End-to-End Data Flow](./docs/02_data_flow.md)
- [Module Specifications](./docs/03_modules.md)
- [Technical Reference and Interview Q&A](./docs/04_interview_qa.md)
- [Execution and Verification Log](./docs/05_execution_log.md)
