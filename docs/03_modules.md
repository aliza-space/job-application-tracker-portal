# Modules & Component Specifications

## 1. Shared Package (`packages/shared`)

- **`packages/shared/src/index.ts` (`@tracker/shared`):**
  - `APPLICATION_STAGES` (`SAVED`, `APPLIED`, `OA`, `SCREEN`, `TECH`, `HM`, `OFFER`, `REJECT`, `WITHDRAWN`, `ACCEPTED`)
  - `APPLICATION_OUTCOMES` (`ACTIVE`, `REJECTED`, `WITHDRAWN`, `NO_RESPONSE`, `ACCEPTED`)
  - `TASK_PRIORITIES` (`LOW`, `MEDIUM`, `HIGH`, `URGENT`)
  - `ALLOWED_STAGE_TRANSITIONS`: Strict directed state-machine map shared by backend `ApplicationsService` and frontend Kanban/detail stage selectors
  - `ApiResponse<T>` and `PaginationMeta` contracts

## 2. Backend Modules (`apps/api/src/`)

| Module | Directory / Entrypoint | What It Does | Key Dependencies |
| :--- | :--- | :--- | :--- |
| `PrismaModule` | `src/prisma/` | Global `PrismaService` managing PostgreSQL `$connect` / `$disconnect` lifecycle hooks | `@prisma/client` |
| `HealthModule` | `src/health/` | `GET /api/v1/health` database connectivity and API readiness endpoint | `PrismaModule` |
| `AuthModule` | `src/auth/` | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`; Argon2id hashing, Passport JWT guard/strategy, `ThrottlerGuard` rate limiting | `argon2`, `@nestjs/jwt`, `passport-jwt`, `@nestjs/throttler` |
| `CompaniesModule` | `src/companies/` | Authenticated company CRUD, duplicate-name conflict protection per user, case-insensitive name/industry/location search, `assertOwnership` helper | `PrismaModule`, `AuthModule` |
| `ContactsModule` | `src/contacts/` | Authenticated recruiter/contact CRUD, company ownership check, search and pagination | `PrismaModule`, `CompaniesModule`, `AuthModule` |
| `ApplicationsModule` | `src/applications/` | Authenticated application CRUD, `PATCH /applications/:id/stage` with transactional `StageHistory`, `GET/POST/DELETE /applications/:id/contacts` links, cascade reminder cleanup on delete | `PrismaModule`, `CompaniesModule`, `ContactsModule`, `QueueModule` |
| `NotesModule` | `src/notes/` | Authenticated note CRUD optionally linked to an application, company, or standalone (`companyNotes` / `notes` relations) | `PrismaModule`, `CompaniesModule`, `AuthModule` |
| `QueueModule` | `src/queue/` | Centralized BullMQ + Redis connection (`queue.constants.ts`) and `RemindersQueueService` (`syncTaskReminder`, `cancelTaskReminder`, `hasPendingJob`) | `@nestjs/bullmq`, `bullmq`, `PrismaModule` |
| `MailModule` | `src/mail/` | Configurable Nodemailer SMTP transport (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`) with `.ics` attachment support | `nodemailer`, `@nestjs/config` |
| `CalendarModule` | `src/calendar/` | Generates RFC 5545 UTC `.ics` calendar events (30-minute default duration, deterministic UID) for tasks | `ics` |
| `TasksModule` | `src/tasks/` | Authenticated task CRUD, filters (`done`, `applicationId`), due-date sorting, reminder rescheduling/reset on `dueAt` updates, and `GET /tasks/:id/calendar` `.ics` export | `QueueModule`, `CalendarModule`, `PrismaModule` |
| `WorkerModule` | `src/worker/` (`src/worker.ts`) | Dedicated worker Nest context running `ReminderProcessor` (atomic lease claims) and `RemindersReconciliationService` (cursor-paginated recovery) | `QueueModule`, `MailModule`, `CalendarModule`, `PrismaModule` |
| Cross-cutting Common | `src/common/` | `CurrentUser` decorator, `PaginationQueryDto`, `AllExceptionsFilter`, `LoggingInterceptor`, `apiResponse()` helper | `@nestjs/common` |

## 3. Reserved / Unimplemented Workspace

- **`apps/nlp/README.md`:** Placeholder workspace reserved for future NLP capabilities. No Python service, model, or training dataset is implemented.
- **`Document` model (`apps/api/prisma/schema.prisma`):** Schema table reserved for future file attachments; upload API routes and storage integrations are intentionally not implemented.

## 4. Frontend Modules (`apps/web/src/`)

| Layer | Paths | Responsibility |
| :--- | :--- | :--- |
| API & Session | `lib/api-client.ts`, `lib/auth-storage.ts`, `lib/auth-context.tsx`, `lib/types.ts`, `lib/utils.ts` | Typed HTTP client, Bearer JWT attachment, `401` logout/redirect handling, stage labels, dark-mode contrast badges (`STAGE_BADGE_CLASSES`, `OUTCOME_BADGE_CLASSES`, `PRIORITY_BADGE_CLASSES`) |
| React Query Hooks | `lib/hooks/use-applications.ts`, `use-companies.ts`, `use-contacts.ts`, `use-notes.ts`, `use-tasks.ts` | Cached API queries and mutations with targeted query invalidation |
| Company Presets | `lib/company-presets.ts`, `components/companies/company-select-field.tsx` | Curated `INDIA_PRODUCT_COMPANIES` and `INDIA_SERVICE_COMPANIES`, manual `Other (Type manually)...` field, and `resolveSelectedCompanyId()` auto-creation/lookup |
| Form Dialogs | `components/applications/application-form-dialog.tsx`, `components/companies/company-form-dialog.tsx`, `components/contacts/contact-form-dialog.tsx`, `components/notes/note-form-dialog.tsx`, `components/tasks/task-form-dialog.tsx` | React Hook Form + Zod validated modals sharing `CompanySelectField` where applicable |
| Layout & UI Primitives | `components/layout/app-shell.tsx`, `breadcrumbs.tsx`, `page-header.tsx`, `components/ui/*`, `components/providers.tsx` | Responsive navigation drawer, dark/light theme support, accessible dialogs, confirm modals, toasts, skeletons |
| App Router Pages | `app/login`, `app/register`, `app/dashboard`, `app/applications`, `app/applications/kanban`, `app/applications/[id]`, `app/tasks`, `app/companies`, `app/contacts`, `app/analytics` | Complete portal workflows including stage transitions, application detail timeline/contacts/notes, `.ics` task downloads, and Recharts pipeline charts |
