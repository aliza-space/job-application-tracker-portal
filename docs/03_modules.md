# Modules & Component Specifications

> **Status:** Steps 1–5 backend & frontend modules implemented.

## 1. Backend Module Map (`apps/api/src/`)
| Module | File Path | Responsibility | Dependencies |
| :--- | :--- | :--- | :--- |
| `@tracker/shared` | `packages/shared/src/index.ts` | Shared enums, stage transition rules, response types | TypeScript |
| `PrismaModule` | `apps/api/src/prisma/` | Global `PrismaService` lifecycle (`$connect` / `$disconnect`) | `@prisma/client` |
| `HealthModule` | `apps/api/src/health/` | `GET /api/v1/health` service & DB connectivity check | `PrismaModule` |
| `AuthModule` | `apps/api/src/auth/` | Register, Login (Argon2id), `/me`, JWT Strategy/Guard, Throttling | `argon2`, `@nestjs/jwt`, `@nestjs/throttler` |
| `CompaniesModule` | `apps/api/src/companies/` | Authenticated CRUD + ownership checks (`assertOwnership`) | `PrismaModule`, `AuthModule` |
| `ContactsModule` | `apps/api/src/contacts/` | Authenticated Contact CRUD, company ownership check, search/pagination | `PrismaModule`, `CompaniesModule`, `AuthModule` |
| `ApplicationsModule` | `apps/api/src/applications/` | Authenticated CRUD, `StageHistory`, `ApplicationContact` link/unlink, delete cleanup | `PrismaModule`, `CompaniesModule`, `ContactsModule`, `QueueModule` |
| `NotesModule` | `apps/api/src/notes/` | Authenticated Note CRUD with optional application/company ownership validation | `PrismaModule`, `CompaniesModule`, `AuthModule` |
| `QueueModule` | `apps/api/src/queue/` | Centralized BullMQ + Redis config & `RemindersQueueService` | `@nestjs/bullmq`, `bullmq`, `PrismaModule` |
| `MailModule` | `apps/api/src/mail/` | Configurable Nodemailer SMTP reminder delivery | `nodemailer`, `@nestjs/config` |
| `CalendarModule` | `apps/api/src/calendar/` | UTC `.ics` event generation (30-min duration, unique UID) | `ics` |
| `TasksModule` | `apps/api/src/tasks/` | Authenticated Task CRUD, filtering/sorting, `.ics` download endpoint | `QueueModule`, `CalendarModule`, `PrismaModule` |
| `WorkerModule` | `apps/api/src/worker/` | Dedicated `ReminderProcessor` (atomic `reminderClaimToken` lease) & cursor-paginated `RemindersReconciliationService` (`src/worker.ts`) | `QueueModule`, `MailModule`, `CalendarModule`, `PrismaModule` |

## 2. Frontend Module Map (`apps/web/src/`)
| Layer / Route | File Path | Responsibility |
| :--- | :--- | :--- |
| API & Auth | `lib/api-client.ts`, `lib/auth-storage.ts`, `lib/auth-context.tsx`, `lib/hooks/*` | Centralized typed fetch wrapper, 401 expiry handling, `sessionStorage` JWT, React Query hooks |
| UI Kit & Shell | `components/ui/*`, `components/layout/*`, `components/providers.tsx` | Accessible modals, confirm dialogs, badges, skeletons, toasts, responsive sidebar/drawer, dark mode |
| Auth Pages | `app/login/page.tsx`, `app/register/page.tsx` | React Hook Form + Zod validated auth forms with password toggle |
| Portal Pages | `app/dashboard/page.tsx`, `app/applications/*`, `app/tasks/page.tsx`, `app/companies/page.tsx`, `app/contacts/page.tsx`, `app/analytics/page.tsx` | Live API views for Dashboard, Kanban, Detail (with linked Tasks, Contacts, Notes), Tasks + `.ics`, Companies, Contacts, and Recharts `StageHistory` Analytics |
