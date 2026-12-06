# Data Flow & Pipeline Mechanics

> **Status:** Steps 1–5.1 implemented (Hardened Lease-Based Reminder Delivery Claims, Crash Recovery, Frontend, REST API, PostgreSQL persistence, BullMQ pipeline, and ICS export).

## 1. End-to-End Data Flow
```mermaid
flowchart TD
    Browser["Next.js 14 Frontend (AppShell + React Query)"] -->|apiRequest + Bearer JWT| Middleware["Helmet + CORS + LoggingInterceptor"]
    Middleware --> Pipe["ValidationPipe (whitelist, forbidNonWhitelisted, transform)"]
    Pipe --> Guard["JwtAuthGuard / ThrottlerGuard"]
    Guard --> Controller["Controller (Auth / Companies / Contacts / Applications / Tasks / Notes / Health)"]
    Controller --> Service["Service Layer (Ownership, Validation, Cleanup)"]
    Service --> Prisma["PrismaService (PostgreSQL Source of Truth)"]
    Service -->|Task create/update/delete or App delete| Queue["RemindersQueueService (BullMQ reminders queue)"]
    Queue --> Redis["Redis 7"]
    Redis --> Worker["ReminderProcessor (worker.ts)"]
    Worker -->|1. Acquire lease: reminderClaimedAt + reminderClaimToken| Prisma
    Worker -->|2. Generate UTC .ics| ICS["CalendarService (ics)"]
    Worker -->|3. Send email if SMTP_HOST set| Mail["MailService (Nodemailer)"]
    Worker -->|4a. On success: set reminderSentAt, clear claim| Prisma
    Worker -->|4b. On failure: token-CAS release claim, reminderSyncPending=true| Prisma
```

## 2. Pipeline Stages
### Stage 1: Frontend API Client & Session Flow
- **Source Files:** `apps/web/src/lib/api-client.ts`, `apps/web/src/lib/auth-storage.ts`, `apps/web/src/lib/auth-context.tsx`
- **Input:** User credentials or authenticated React Query hook requests.
- **Transformation:** `apiRequest` attaches `Authorization: Bearer <token>` from memory/`sessionStorage`, unwraps `{ success, data, meta }`, normalizes API errors into `ApiClientError`, and clears session + redirects to `/login` on `401 Unauthorized`.

### Stage 2: Transactional Application & Stage History Persistence
- **Source File:** `apps/api/src/applications/applications.service.ts`
- **Input:** `CreateApplicationDto`, `UpdateApplicationStageDto`, or `DELETE /applications/:id`
- **Transformation:** Verifies optional `companyId` ownership, validates `ALLOWED_STAGE_TRANSITIONS`, writes `StageHistory` transactionally, and on deletion deletes linked tasks and cancels pending BullMQ reminder jobs.

### Stage 3: Reminder State Model, Claim Acquisition & Crash Recovery
- **Source Files:** `apps/api/src/tasks/tasks.service.ts`, `apps/api/src/queue/reminders-queue.service.ts`, `apps/api/src/worker/reminder.processor.ts`, `apps/api/src/worker/reminders-reconciliation.service.ts`

#### Reminder State Model (PostgreSQL `tasks` table)
| State | `reminderSentAt` | `reminderClaimedAt` | `reminderClaimToken` | `reminderSyncPending` |
| :--- | :--- | :--- | :--- | :--- |
| Not sent & unclaimed | `null` | `null` | `null` | `false` (or `true` if Redis enqueue failed) |
| Claimed (awaiting delivery) | `null` | `> now - REMINDER_CLAIM_LEASE_MS` | `<uuid>` | `false` |
| Successfully sent | `<timestamp>` | `null` | `null` | `false` |
| Delivery failed (retryable) | `null` | `null` | `null` | `true` |
| Claim expired (crashed worker) | `null` | `<= now - REMINDER_CLAIM_LEASE_MS` | `<old-uuid>` | `false` or `true` |

#### Claim Acquisition, Release & Stale-Worker Protection
1. `ReminderProcessor` validates task existence, `done === false`, non-overdue `dueAt`, matching `scheduledForDueAt`, `reminderSentAt === null`, and `mailService.isConfigured()`.
2. When `SMTP_HOST` is unconfigured, `ReminderProcessor` exits early (`skipped_smtp_unconfigured`) without acquiring a claim or setting `reminderSentAt`, and `RemindersReconciliationService` pauses re-enqueueing so unsendable jobs do not loop.
3. Claim acquisition executes an atomic `prisma.task.updateMany` requiring `done: false`, `reminderSentAt: null`, `dueAt: task.dueAt`, and `OR: [{ reminderClaimedAt: null }, { reminderClaimedAt: { lte: leaseCutoff } }]`, setting `reminderClaimedAt = now` and a fresh UUID `reminderClaimToken`.
4. Only after `MailService.sendTaskReminder` succeeds does the worker finalize the row with `where: { id: task.id, reminderClaimToken: claimToken }`, setting `reminderSentAt = new Date()` and clearing `reminderClaimedAt`, `reminderClaimToken`, and `reminderSyncPending`.
5. On SMTP failure, `releaseOwnedClaim` clears `reminderClaimedAt` and `reminderClaimToken` **only** where `reminderClaimToken === claimToken` (preventing a stale worker from clearing a newer worker's claim), sets `reminderSyncPending = true`, and rethrows so BullMQ retries with exponential backoff.

#### Lease Expiry, BullMQ Stalled-Job Recovery & Reconciliation
- Default lease duration: `REMINDER_CLAIM_LEASE_MS=300000` (5 minutes).
- If a worker crashes mid-delivery:
  - BullMQ stalled-job recovery may re-run the active job sooner than `REMINDER_CLAIM_LEASE_MS`; while the lease is still unexpired, `ReminderProcessor` returns `skipped_active_claim` to prevent concurrent duplicate sends.
  - Once `now >= reminderClaimedAt + REMINDER_CLAIM_LEASE_MS`, `RemindersReconciliationService` finds the task (`reminderClaimedAt <= leaseCutoff`), clears the expired claim using CAS on the observed `reminderClaimToken`, checks `hasPendingJob` (evaluating BullMQ job state so `failed`/`completed` jobs do not block re-enqueueing), and re-schedules `reminder-task-${task.id}`.
  - Reconciliation processes up to `100` earliest-due eligible tasks per cycle (`orderBy: [{ dueAt: 'asc' }, { id: 'asc' }]`) using a rolling `lastScannedTaskId` Prisma cursor (`cursor: { id }, skip: 1`), wrapping around once fewer than 100 rows remain so backlogs exceeding 100 tasks progress without starving later tasks.

#### Delivery Guarantee & Remaining Duplicate Window
- **Guarantee:** **At-least-once delivery** with PostgreSQL row-level lease protection and bounded duplicate risk.
- **Limitation:** Because Nodemailer SMTP delivery and PostgreSQL persistence cannot participate in a two-phase atomic commit, if a worker successfully transmits an email to the SMTP server and crashes *before* updating `reminderSentAt`, lease expiry + reconciliation will re-deliver the reminder.

## 3. Storage & Serialization Formats
- PostgreSQL 16 relational tables defined in `apps/api/prisma/schema.prisma` with SQL migrations under `apps/api/prisma/migrations/` (`20261204000000_init_with_reminder_claims` and `20261204010000_extend_notes_optional_links`).
- Redis 7 AOF persistence for BullMQ delayed jobs (`reminders` queue).
- RFC 5545 UTC `.ics` streams served with `Content-Type: text/calendar; charset=utf-8`.
