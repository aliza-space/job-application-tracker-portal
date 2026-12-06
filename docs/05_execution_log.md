# Execution & Validation Log

This chronological log records every engineering step completed in the **Job Application Tracker Portal**, along with validation commands and observed outcomes.

---

## Log History

### [2026-12-04] Steps 1-3: Monorepo Foundation, Prisma Schema, and Core NestJS APIs
- **Implemented:** Initialized npm workspaces monorepo (`packages/shared`, `apps/api`, `apps/web`, reserved `apps/nlp`, `infra/docker-compose.yml`), Prisma schema (`9` models, `3` enums), `AuthModule` (Argon2id + JWT + Throttler), `HealthModule`, `CompaniesModule`, and `ApplicationsModule` (transactional `StageHistory` & transition checks).
- **Verified:** `prisma format/validate/generate`, `tsc --noEmit`, `nest build`, `next build`, Jest unit (`2 suites, 6 tests`), and HTTP E2E mocks (`1 suite, 11 tests`). Live DB commands remained blocked until Docker was installed.

### [2026-12-04] Step 4: Tasks, BullMQ/Redis Worker, Mail, Calendar `.ics`, and Cleanup
- **Implemented:** Added Redis 7 to `infra/docker-compose.yml`, `QueueModule` (`RemindersQueueService`), `MailModule`, `CalendarModule` (UTC `.ics`), `TasksModule`, dedicated `src/worker.ts` (`WorkerModule`), and reminder cleanup when deleting applications.
- **Verified:** Jest unit (`6 suites, 22 tests`) and HTTP E2E mocks (`1 suite, 17 tests`).

### [2026-12-04] Step 5: Complete Next.js 14 Frontend & Phase 12 Reliability Fixes
- **Implemented:** Built React Query API client (`api-client.ts`), `AuthProvider`, responsive `AppShell` with dark mode, Dashboard, Applications list + Kanban + Detail pages, Tasks + `.ics`, Companies, Contacts UI, Recharts Analytics, and Vitest RTL suite (`9 tests`). Fixed initial pre-send claim ordering in `ReminderProcessor`.

### [2026-12-04] Step 5.1: Hardened Lease-Based Reminder Claims & Crash Recovery
- **Implemented:** Added `reminderClaimedAt`, `reminderClaimToken`, and `REMINDER_CLAIM_LEASE_MS=300000` (`5` minutes). Updated `ReminderProcessor` to set `reminderSentAt` strictly after SMTP succeeds and release failed claims using `reminderClaimToken` CAS. Added `RemindersReconciliationService` lease-expiry recovery and `apps/api/test/reminder-claims.pg-spec.ts`.
- **Verified:** API unit tests expanded to `7 suites, 32 tests`.

### [2026-12-04] Step 6: Contacts, Application-Contacts, and Notes Backend + Frontend Integration
- **Implemented:** Extended `Note` (`title?`, optional `applicationId`/`companyId`), added migration `20261204010000_extend_notes_optional_links`, implemented `ContactsModule`, `/applications/:id/contacts` association routes, and `NotesModule`, and wired `/contacts` and `/applications/[id]` frontend views.
- **Verified:** API unit (`9 suites, 41 tests`), HTTP E2E (`1 suite, 18 tests`), and Web Vitest (`11 tests`).

### [2026-12-04] Step 7: Infrastructure Hardening & Backlog Starvation Fix
- **Implemented:** Removed UTF-8 BOM from Prisma migration SQL/lock files, restricted Docker Compose ports to `127.0.0.1`, added rolling `lastScannedTaskId` cursor pagination (`100` rows per cycle) in `RemindersReconciliationService`, and expanded `reminder-claims.pg-spec.ts`.
- **Verified:** API unit (`9 suites, 42 tests`), HTTP E2E (`1 suite, 18 tests`), Web Vitest (`11 tests`).

### [2026-12-06] Live Docker Infrastructure Bring-Up, UI Fixes, and Company Presets
- **Implemented:**
  - Verified healthy `job-tracker-postgres` (`postgres:16-alpine` on `127.0.0.1:5432`) and `job-tracker-redis` (`redis:7-alpine` on `127.0.0.1:6379`) and configured local `.env`, `apps/api/.env`, and `apps/web/.env.local` (ignored by Git).
  - Applied Prisma migrations via `prisma migrate deploy` (`Database schema is up to date!`).
  - Fixed dark-mode light-badge contrast issue in `apps/web/tailwind.config.ts` (`darkMode: 'class'` aligned with app styling) and `apps/web/src/lib/utils.ts` (`STAGE_BADGE_CLASSES`, `OUTCOME_BADGE_CLASSES`, `PRIORITY_BADGE_CLASSES`).
  - Added `http://127.0.0.1:3000` dev CORS alias in `apps/api/src/main.ts` so frontend fetches succeed cleanly on localhost.
  - Added Indian product-based and service-based company presets plus `Other (Type manually)...` entry via `apps/web/src/lib/company-presets.ts` and `apps/web/src/components/companies/company-select-field.tsx`, integrated into `ApplicationFormDialog` and `ContactFormDialog`, with 2 new Vitest tests.
- **Verified:**
  - `npm.cmd --workspace=apps/web run typecheck` and `npm.cmd run test:web` (`13/13` tests passed).
  - Verified live Next.js routes (`/applications`, `/contacts`) returning HTTP `200`.

### [2026-12-06] GitHub Preparation, Secret Audit, Screenshots, and Documentation Cleanup
- **Implemented:**
  - Removed hardcoded `POSTGRES_PASSWORD` fallback from `infra/docker-compose.yml` (requiring root `.env`) and updated `package.json` `docker:up`/`docker:down` with `--env-file .env`.
  - Hardened `.gitignore` to exclude all `.env*` secrets (keeping `.env.example`), build outputs, logs, and OS/IDE files.
  - Authored root `README.md`, committed clean codebase (`e218699`) and screenshots under `images/` (`1989776`), and pushed to `https://github.com/aliza-space/job-application-tracker-portal`.
  - Removed outdated empty template docs (`04_dataset.md`, `05_model_learning.md`), renumbered `06_execution_log.md` to `05_execution_log.md`, updated `docs/01_architecture.md`, `02_data_flow.md`, `03_modules.md`, and created `docs/04_interview_qa.md`.
- **Latest Verification Results (2026-12-06):**
  - `npm.cmd run prisma:validate`: Passed.
  - `npm.cmd --workspace=apps/api run typecheck`: Passed.
  - `npm.cmd --workspace=apps/web run typecheck`: Passed.
  - `npm.cmd run test:api`: Passed (`9` suites, `42/42` tests, mocked dependencies).
  - `npm.cmd run test:api:e2e`: Passed (`1` suite, `18/18` tests, in-memory mocks).
  - `npm.cmd run test:web`: Passed (`1` file, `13/13` tests, mocked `fetch`).
