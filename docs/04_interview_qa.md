# Technical Reference & Interview Preparation Q&A

This guide explains the engineering decisions, internals, trade-offs, and honest project scope of the **Job Application Tracker Portal**, structured around common technical and manager interview questions.

---

## 1. Architecture & System Design Questions

### Q1: What does this project do, and what problem does it solve?
**Answer:**
The **Job Application Tracker Portal** replaces scattered spreadsheets, inbox threads, notes apps, and manual calendar alerts with a unified multi-user portal. Users track job applications across 10 hiring stages with an audit log (`StageHistory`), organize companies (including built-in Indian product/service presets and custom entries), link recruiters/interviewers (`Contact` via `ApplicationContact`), record role/company `Note` entries, visualize pipeline funnels, export `.ics` calendar invites, and schedule automated email reminders via a background worker.

### Q2: What is the architecture of the project, and why did you choose a monorepo?
**Answer:**
It is an **npm workspaces TypeScript monorepo** with four main parts plus local infrastructure:
1. **`apps/web` (Next.js 14 App Router + React + Tailwind CSS):** Presentation layer using TanStack React Query for server state and React Hook Form + Zod for validation.
2. **`apps/api` (`src/main.ts`, NestJS 10):** Stateless REST API under `/api/v1` with global `ValidationPipe`, Helmet, CORS, Throttler rate limiting, JWT auth, and Prisma ORM.
3. **`apps/api` (`src/worker.ts`, `WorkerModule`):** Standalone NestJS application context consuming BullMQ jobs from Redis 7 to send SMTP reminder emails and run crash-recovery reconciliation against PostgreSQL.
4. **`packages/shared` (`@tracker/shared`):** Shared TypeScript contracts—stages (`APPLICATION_STAGES`), outcomes (`APPLICATION_OUTCOMES`), task priorities (`TASK_PRIORITIES`), `ALLOWED_STAGE_TRANSITIONS`, and `ApiResponse<T>` / `PaginationMeta`.
5. **`infra/docker-compose.yml`:** Local PostgreSQL 16 and Redis 7 containers bound strictly to `127.0.0.1`.
6. **`apps/nlp`:** Intentionally unimplemented placeholder reserved for future NLP work.

Using a monorepo lets the frontend and backend share `ALLOWED_STAGE_TRANSITIONS` and API response types directly from `@tracker/shared` without publishing separate npm packages, preventing client/server stage-enum drift.

### Q3: Why did you separate `src/main.ts` (HTTP API) from `src/worker.ts` (Background Worker)?
**Answer:**
`AppModule` serves synchronous HTTP traffic, while `WorkerModule` boots `NestFactory.createApplicationContext` with `ReminderProcessor` (`@Processor('reminders')`) and `RemindersReconciliationService`. Separating them means:
- You can scale API servers and background workers independently.
- An HTTP server restart or horizontal scale-out does not accidentally register duplicate BullMQ processors or compete with HTTP request handling during heavy mail retries.

---

## 2. Data Flow & Lifecycle Questions

### Q4: Walk me through the end-to-end data flow when a user creates an application with a company and later updates its stage.
**Answer:**
1. **Company Resolution (`apps/web`):** In `ApplicationFormDialog`, `CompanySelectField` combines saved companies (`GET /api/v1/companies`) with `INDIA_PRODUCT_COMPANIES`, `INDIA_SERVICE_COMPANIES`, and `Other (Type manually)...`. On submit, `resolveSelectedCompanyId()` either reuses a matching saved company ID or calls `POST /api/v1/companies` via `useCreateCompany()` to create a real PostgreSQL `Company` row first.
2. **Request Validation (`apps/web` -> `apps/api`):** `apiRequest` sends `POST /api/v1/applications` with `Authorization: Bearer <token>`. NestJS passes it through `LoggingInterceptor`, `ValidationPipe` (`whitelist: true, forbidNonWhitelisted: true`), and `JwtAuthGuard`.
3. **Database Persistence:** `ApplicationsService.create` verifies the optional `companyId` belongs to `userId` and creates the `Application` plus an initial `StageHistory` record inside a transaction.
4. **Stage Update (`PATCH /api/v1/applications/:id/stage`):** Both the Kanban board (`apps/web/src/app/applications/kanban/page.tsx`) and detail view call the dedicated stage endpoint. The backend checks `ALLOWED_STAGE_TRANSITIONS[currentStage]` (rejecting invalid moves like transitions out of terminal stages `REJECT`, `WITHDRAWN`, `ACCEPTED`), updates `application.stage`, and appends a new `StageHistory` row inside `prisma.$transaction`.

### Q5: Why separate `PATCH /applications/:id` from `PATCH /applications/:id/stage`?
**Answer:**
General metadata edits (salary, role title, posting URL, notes) should not bypass workflow rules or skip audit logging. Isolating stage transitions into `PATCH /applications/:id/stage` enforces `ALLOWED_STAGE_TRANSITIONS` and guarantees every stage mutation writes an immutable `StageHistory` entry atomically.

---

## 3. Module-by-Module Deep Dive

### Q6: What are the modules, and what does each module do?
**Answer (Backend - `apps/api/src/`):**
- **`PrismaModule`:** Global lifecycle wrapper (`PrismaService`) managing PostgreSQL connections.
- **`HealthModule`:** Exposes `GET /api/v1/health` to confirm API and database readiness.
- **`AuthModule`:** Handles `/auth/register`, `/auth/login`, `/auth/me`, Argon2id password hashing, JWT issuance/verification (`JwtStrategy`), and rate limiting (`ThrottlerModule`).
- **`CompaniesModule`:** Company CRUD with per-user duplicate-name prevention (`@@unique([userId, name])`) and shared `assertOwnership` checks.
- **`ContactsModule`:** Recruiter/interviewer directory CRUD, company link validation, and search/pagination.
- **`ApplicationsModule`:** Core pipeline CRUD, stage transition transactions (`StageHistory`), `ApplicationContact` link/unlink routes, and reminder cancellation when deleting an application.
- **`NotesModule`:** Interview/research notes (`Note`) supporting optional `applicationId` and/or `companyId` ownership validation.
- **`TasksModule`:** Task CRUD, priority (`LOW`, `MEDIUM`, `HIGH`, `URGENT`), completion toggling, reminder reset when `dueAt` changes, and `.ics` download (`GET /tasks/:id/calendar`).
- **`QueueModule`:** Configures BullMQ `reminders` queue (`RemindersQueueService`) and deterministic job IDs (`reminder-task-${taskId}`, 30-minute lead time `REMINDER_LEAD_TIME_MS`).
- **`CalendarModule`:** Uses `ics` to generate RFC 5545 UTC calendar events (30-minute duration).
- **`MailModule`:** Wraps Nodemailer SMTP delivery; explicitly checks `SMTP_HOST` configuration and attaches `.ics` reminders cleanly.
- **`WorkerModule` (`src/worker.ts`):** Executes `ReminderProcessor` and `RemindersReconciliationService`.

**Answer (Frontend - `apps/web/src/`):**
- **`lib/api-client.ts` & `lib/auth-*`:** Typed fetch wrapper, token attachment, `{ success, data, meta }` unwrapping, `401` logout/redirect handling, and `AuthProvider`.
- **`lib/hooks/*`:** React Query hooks (`use-applications`, `use-companies`, `use-contacts`, `use-notes`, `use-tasks`) handling cache invalidation on mutations.
- **`lib/company-presets.ts` & `components/companies/company-select-field.tsx`:** Indian product/service company presets + manual entry logic shared by both `ApplicationFormDialog` and `ContactFormDialog`.
- **`app/*` Pages:** Login, Register, Dashboard, Applications List, Kanban Board, Application Detail (timeline + tasks + contacts + notes), Tasks & Reminders, Companies, Contacts, and Analytics.

---

## 4. Distributed Systems & Reminder Worker Questions

### Q7: How do background reminders work, and how do you prevent duplicate emails or lost jobs?
**Answer:**
When a task has a `dueAt` timestamp, `RemindersQueueService` schedules a delayed BullMQ job `reminder-task-${taskId}` in Redis for `dueAt - 30 minutes`.

To make delivery reliable under concurrency, Redis outages, or worker crashes, PostgreSQL stores four fields on `Task`:
- `reminderSentAt`: Set **only after** Nodemailer SMTP send succeeds (never before).
- `reminderClaimedAt`: Timestamp when a worker acquires a delivery lease (`REMINDER_CLAIM_LEASE_MS=300000`, 5 minutes).
- `reminderClaimToken`: Fresh UUID identifying the exact worker execution that owns the lease.
- `reminderSyncPending`: Boolean fallback flag set if Redis was unavailable during scheduling or after a transient SMTP failure.

**Why this prevents races and crashes cleanly:**
1. Before sending, `ReminderProcessor` executes an atomic conditional `prisma.task.updateMany` checking `done: false`, `reminderSentAt: null`, matching `dueAt`, and `OR: [{ reminderClaimedAt: null }, { reminderClaimedAt: { lte: leaseCutoff } }]`, setting `reminderClaimedAt = now` and `reminderClaimToken = uuid`. Only one worker gets `count === 1`.
2. If SMTP fails, `releaseOwnedClaim` clears `reminderClaimedAt` / `reminderClaimToken` **only** where `reminderClaimToken === claimToken` (compare-and-swap / CAS). A slow/stale worker cannot accidentally unlock a newer worker's lease.
3. If Redis fails during task creation, `reminderSyncPending = true` persists in PostgreSQL. `RemindersReconciliationService` wakes up every `REMINDER_RECONCILE_INTERVAL_MS` (default 60s), scans up to 100 earliest-due eligible tasks using a rolling `lastScannedTaskId` Prisma cursor (so large backlogs never starve later tasks), releases expired leases via CAS, checks BullMQ job state, and re-enqueues missing jobs.

### Q8: What delivery guarantee does the reminder system provide, and what edge case still exists?
**Answer:**
It provides **at-least-once delivery** with bounded duplicate risk. Because Nodemailer SMTP and PostgreSQL do not share a two-phase commit (2PC), if an SMTP server accepts an email and the worker process crashes *immediately before* writing `reminderSentAt`, the lease will expire after 5 minutes and reconciliation will re-deliver the email. Every other failure path (pre-send crash, Redis outage, concurrent job pick-up, SMTP error) is protected without duplicate sends.

---

## 5. Dataset & Model Performance Questions (Honest Project Scope)

### Q9: What dataset did you use?
**Answer:**
**No ML training dataset is used in this project.** This system is a deterministic full-stack transactional web application backed by relational user data in PostgreSQL, not a trained machine-learning pipeline.

The only curated static data in the codebase is:
- **User-curated application/company/contact/task/note records** stored in PostgreSQL via Prisma.
- **26 pre-configured Indian product-based and service-based company presets** in `apps/web/src/lib/company-presets.ts` (15 product-based such as Zoho, Freshworks, Flipkart, Swiggy, Zomato, Razorpay, PhonePe, CRED, Zerodha, Postman, BrowserStack, Google India, Microsoft India, Amazon India, Atlassian India; and 11 service-based such as TCS, Infosys, Wipro, HCLTech, Tech Mahindra, Cognizant, Accenture India, Capgemini India, LTIMindtree, Persistent Systems, Mphasis) plus manual custom entry.
- **Synthetic test fixtures** used exclusively inside automated Jest and Vitest suites.

### Q10: What is the performance score of the model?
**Answer:**
**There is no ML/NLP model trained or evaluated in this codebase, so there is no accuracy, F1, precision/recall, or loss score.**

`apps/nlp` (`apps/nlp/README.md`) is explicitly documented as a reserved placeholder for a future phase (such as resume parsing or job-description keyword extraction). Rather than fabricating metrics or shipping mock AI predictions, I prioritized rock-solid transactional APIs, strict data ownership, frontend UX, and distributed BullMQ crash recovery first.

*Follow-up talking point if asked how you would add NLP later:*
> "Because `apps/nlp` is already isolated as its own workspace and the Prisma schema already includes a reserved `Document` table (`storageKey`, `mimeType`, `sizeBytes`), adding resume-to-JD matching later fits cleanly as an asynchronous BullMQ job that reads stored job descriptions and resumes without blocking the NestJS API."

### Q11: Since there is no ML model, what engineering verification and test metrics DO you have?
**Answer:**
Every layer is backed by automated checks run after the latest code edits:
- **Prisma schema validation (`prisma:validate`)** and strict TypeScript compilation (`tsc --noEmit` on both `apps/api` and `apps/web`).
- **Backend unit tests (`npm run test:api`):** 9 Jest suites, 42 tests passing (covering auth, contacts, notes, applications, `.ics` calendar export, Nodemailer config handling, BullMQ outage marking, atomic reminder lease claims, stale-worker token isolation, and cursor-based reconciliation using mocked dependencies).
- **Backend HTTP E2E tests (`npm run test:api:e2e`):** 1 Supertest suite, 18 tests passing (covering registration, duplicate email `409`, Argon2id login, JWT guards, validation pipe rejection of unknown fields, transactional stage changes, `.ics` responses, cross-user `404` isolation, cascade deletes, and contact linking using in-memory Prisma/BullMQ mocks).
- **Frontend UI tests (`npm run test:web`):** 1 Vitest + React Testing Library file, 13 tests passing (covering login/register validation, application creation, Indian preset + custom manual company creation, contacts CRUD, and notes/contact linking against mocked `fetch`).
- **Live PostgreSQL lease integration suite (`apps/api/test/reminder-claims.pg-spec.ts`):** Verified SQL-level `updateMany` atomic claim behavior when executed against running PostgreSQL (`npm --workspace=apps/api run test:pg`).

---

## 6. Security, Database & Frontend Questions

### Q12: How did you design database schema integrity and security?
**Answer:**
- **Password hashing:** Uses **Argon2id** (`argon2.argon2id`), resistant to GPU/ASIC brute-force attacks compared to fast hashes or older bcrypt setups, and `SAFE_USER_SELECT` explicitly omits `passwordHash` from API responses.
- **Tenant isolation:** Every `Company`, `Contact`, `Application`, `StageHistory`, `Task`, and `Note` stores `userId`. Cross-user lookups return `404 NotFoundException` so attackers cannot enumerate valid IDs belonging to other users.
- **Input hardening:** NestJS `ValidationPipe` runs globally with `whitelist: true` and `forbidNonWhitelisted: true`, stripping or rejecting unexpected payload fields, alongside Helmet HTTP headers, explicit CORS origin configuration, and `@nestjs/throttler` on auth endpoints.
- **Secret & infra hygiene:** `.env` files are excluded in `.gitignore`, `infra/docker-compose.yml` requires `POSTGRES_PASSWORD` via `.env` (no hardcoded fallback password), and PostgreSQL/Redis bind only to `127.0.0.1`.

### Q13: How is the Analytics page computed, and how would you scale it?
**Answer:**
Currently `apps/web/src/app/analytics/page.tsx` fetches up to 100 applications (`limit: 100`) and fans out per-application `GET /applications/:id` queries via React Query `useQueries` to aggregate historical `StageHistory` funnels, stage distributions, and monthly application volume client-side with Recharts.

**Scaling improvement I would make next:** For users with thousands of applications, that N+1 fan-out and 100-item cap would become a bottleneck. Moving those counts into a single backend `GET /api/v1/analytics/summary` endpoint backed by PostgreSQL `GROUP BY` / SQL aggregation queries keeps payload sizes constant regardless of history length.

### Q14: What are the current known limitations / future production improvements?
**Answer (Great to state proactively to senior interviewers):**
1. **Authentication tokens:** Frontend currently keeps JWTs in memory + `sessionStorage` to match stateless Bearer endpoints; production hardening should migrate to `HttpOnly`, `Secure`, `SameSite` cookies with refresh-token rotation and revocation.
2. **Document uploads:** `Document` exists in `prisma/schema.prisma`, but signed-URL object storage (S3/R2) upload endpoints are intentionally left for a future phase.
3. **Analytics aggregation:** Moving Recharts funnel calculations from client-side `useQueries` to server-side SQL aggregation.
4. **Live SMTP integration:** Local development leaves `SMTP_HOST` optional (worker logs and skips safely when blank); production deployment requires a real SMTP provider (SES/Postmark/Resend) or Mailpit test sink verification.
5. **NLP module (`apps/nlp`):** Adding asynchronous resume/job-description parsing and skill-gap scoring once `Document` storage is wired up.
