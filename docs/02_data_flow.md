# Data Flow & Pipeline Mechanics

## 1. End-to-End Request & Worker Flow

```mermaid
flowchart TD
    Browser["Next.js 14 Frontend (AppShell + React Query)"] -->|apiRequest + Bearer JWT| Middleware["Helmet + CORS + LoggingInterceptor"]
    Middleware --> Pipe["ValidationPipe (whitelist, forbidNonWhitelisted, transform)"]
    Pipe --> Guard["JwtAuthGuard / ThrottlerGuard"]
    Guard --> Controller["REST Controllers (/api/v1/*)"]
    Controller --> Service["Service Layer (Ownership, Validation, Cleanup)"]
    Service --> Prisma["PrismaService (PostgreSQL Source of Truth)"]
    Service -->|Task create/update/delete or App delete| Queue["RemindersQueueService (BullMQ reminders queue)"]
    Queue --> Redis["Redis 7 (AOF)"]
    Redis --> Worker["ReminderProcessor (src/worker.ts)"]
    Worker -->|1. Atomic CAS Lease: reminderClaimedAt + reminderClaimToken| Prisma
    Worker -->|2. Build UTC .ics attachment| ICS["CalendarService (ics)"]
    Worker -->|3. Deliver email when SMTP_HOST configured| Mail["MailService (Nodemailer)"]
    Worker -->|4a. Success: set reminderSentAt, clear claim| Prisma
    Worker -->|4b. Failure: token-CAS release, reminderSyncPending=true| Prisma
```

## 2. Core Data Pipelines

### A. Frontend Session & API Envelope Flow
- **Files:** `apps/web/src/lib/api-client.ts`, `apps/web/src/lib/auth-storage.ts`, `apps/web/src/lib/auth-context.tsx`
- **Behavior:**
  1. Login or registration receives `{ user, accessToken }` from `/api/v1/auth/*` and stores the token in module memory + `sessionStorage`.
  2. `apiRequest` attaches `Authorization: Bearer <token>`, parses `{ success, data, meta }` responses cleanly, and normalizes errors into `ApiClientError`.
  3. Any `401 Unauthorized` response on protected endpoints clears cached auth state and redirects the user to `/login`.

### B. Company Preset & Custom Entry Resolution Flow
- **Files:** `apps/web/src/lib/company-presets.ts`, `apps/web/src/components/companies/company-select-field.tsx`, `apps/web/src/components/applications/application-form-dialog.tsx`, `apps/web/src/components/contacts/contact-form-dialog.tsx`
- **Behavior:**
  1. `CompanySelectField` merges the user's saved companies with `INDIA_PRODUCT_COMPANIES` and `INDIA_SERVICE_COMPANIES` (filtering out presets whose name already exists case-insensitively in saved companies), plus `Other (Type manually)...` (`__custom__`).
  2. On form submission, `resolveSelectedCompanyId` either returns the existing `companyId` (including case-insensitive matches in saved companies) or calls `POST /api/v1/companies` via `useCreateCompany()` to create a real PostgreSQL `Company` row first, then passes its returned `id` to `/applications` or `/contacts`.

### C. Transactional Application Stage Pipeline & Cascade Cleanup
- **Files:** `apps/api/src/applications/applications.service.ts`, `packages/shared/src/index.ts`
- **Stages (10):** `SAVED`, `APPLIED`, `OA`, `SCREEN`, `TECH`, `HM`, `OFFER`, `REJECT`, `WITHDRAWN`, `ACCEPTED` (`REJECT`, `WITHDRAWN`, `ACCEPTED` are terminal stages with `[]` allowed transitions).
- **Stage Transition Flow (`PATCH /applications/:id/stage`):**
  1. Verifies application ownership (`userId`).
  2. Validates `dto.toStage` against `ALLOWED_STAGE_TRANSITIONS[current.stage]`.
  3. Executes `prisma.$transaction`: updates `application.stage` (and optional `outcome`/`appliedAt` behavior) and creates a `StageHistory` record (`fromStage`, `toStage`, `note`, `changedAt`).
- **Delete Cleanup (`DELETE /applications/:id`):** Collects linked tasks, cancels any pending BullMQ reminder jobs (`RemindersQueueService.cancelTaskReminder`), and deletes the application (cascading linked `StageHistory`, `ApplicationContact`, `Task`, and `Note` rows).

### D. Reminder State Machine & Crash Recovery

PostgreSQL `tasks` table stores durable delivery state across crashes and restarts:

| State | `reminderSentAt` | `reminderClaimedAt` | `reminderClaimToken` | `reminderSyncPending` |
| :--- | :--- | :--- | :--- | :--- |
| Not sent & unclaimed | `null` | `null` | `null` | `false` (`true` if Redis enqueue failed) |
| Claimed (awaiting delivery) | `null` | `> now - REMINDER_CLAIM_LEASE_MS` | `<uuid>` | `false` |
| Successfully sent | `<timestamp>` | `null` | `null` | `false` |
| Delivery failed (retryable) | `null` | `null` | `null` | `true` |
| Claim expired (crashed worker) | `null` | `<= now - REMINDER_CLAIM_LEASE_MS` | `<old-uuid>` | `false` or `true` |

#### Claim & Recovery Mechanics
1. **Enqueue (`RemindersQueueService`):** Schedules deterministic job ID `reminder-task-${task.id}` for `dueAt - 30 minutes` (`REMINDER_LEAD_TIME_MS`). If Redis is down during task creation/update, catches the error and marks `reminderSyncPending = true` in PostgreSQL so reconciliation recovers it later.
2. **Pre-checks (`ReminderProcessor`):** Confirms task exists, `done === false`, not expired/already sent (`reminderSentAt === null`), `scheduledForDueAt` matches current `task.dueAt`, and `mailService.isConfigured()`. If `SMTP_HOST` is blank, returns `skipped_smtp_unconfigured` without marking `reminderSentAt` or claiming a lease.
3. **Atomic Lease Acquisition:** Uses `prisma.task.updateMany` conditioned on `done: false`, `reminderSentAt: null`, `dueAt`, and `OR: [{ reminderClaimedAt: null }, { reminderClaimedAt: { lte: leaseCutoff } }]`, setting `reminderClaimedAt = now` and a fresh UUID `reminderClaimToken`.
4. **Post-Send Finalization:** Only after `MailService.sendTaskReminder` succeeds does the worker execute `updateMany` with `{ id, reminderClaimToken: claimToken }` to set `reminderSentAt = new Date()` and clear `reminderClaimedAt`, `reminderClaimToken`, and `reminderSyncPending`.
5. **Failure Isolation & Stale-Worker CAS:** On SMTP failure, `releaseOwnedClaim` clears claim fields **only** if `reminderClaimToken === claimToken` (preventing a slow/stale worker from releasing another active worker's lease), sets `reminderSyncPending = true`, and rethrows for BullMQ exponential backoff retries.
6. **Cursor-Paginated Reconciliation (`RemindersReconciliationService`):** Every `REMINDER_RECONCILE_INTERVAL_MS` (default `60000` ms), when `SMTP_HOST` is configured, scans up to `100` earliest-due pending or lease-expired tasks (`orderBy: [{ dueAt: 'asc' }, { id: 'asc' }]`) using a rolling `lastScannedTaskId` cursor (`cursor: { id }, skip: 1`), releases expired leases via `reminderClaimToken` CAS, checks BullMQ job state (`hasPendingJob`), and re-enqueues missing reminders.

#### Delivery Guarantee & Boundary
- **Guarantee:** **At-least-once delivery** with PostgreSQL row-level lease locking and bounded duplicate risk.
- **Boundary:** SMTP transmission and a PostgreSQL commit cannot share an atomic two-phase transaction; if a worker crashes strictly after SMTP accepts the email and before the final PostgreSQL update, lease expiry + reconciliation will retry delivery.
