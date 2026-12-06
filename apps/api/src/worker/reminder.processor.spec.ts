import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';
import { CalendarService } from '../calendar/calendar.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReminderJobPayload, ReminderProcessor } from './reminder.processor';

interface StatefulTaskRecord {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  done: boolean;
  dueAt: Date | null;
  reminderSentAt: Date | null;
  reminderClaimedAt: Date | null;
  reminderClaimToken: string | null;
  reminderSyncPending: boolean;
  user: { id: string; email: string; fullName: string | null };
  application: {
    id: string;
    roleTitle: string;
    company: { id: string; name: string } | null;
  } | null;
}

function createStatefulTaskPrisma(initialTask: StatefulTaskRecord | null) {
  let row: StatefulTaskRecord | null = initialTask ? { ...initialTask } : null;

  return {
    getRow: () => (row ? { ...row } : null),
    task: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        if (!row || row.id !== where.id) return null;
        return { ...row };
      }),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: {
            id: string;
            done?: boolean;
            reminderSentAt?: Date | null;
            dueAt?: Date;
            reminderClaimToken?: string;
            OR?: Array<{
              reminderClaimedAt?: null | { lte: Date };
            }>;
          };
          data: Partial<StatefulTaskRecord>;
        }) => {
          if (!row || row.id !== where.id) return { count: 0 };
          if (where.done !== undefined && row.done !== where.done) return { count: 0 };
          if (where.reminderSentAt !== undefined && row.reminderSentAt !== where.reminderSentAt) {
            return { count: 0 };
          }
          if (
            where.dueAt !== undefined &&
            row.dueAt?.getTime() !== where.dueAt.getTime()
          ) {
            return { count: 0 };
          }
          if (
            where.reminderClaimToken !== undefined &&
            row.reminderClaimToken !== where.reminderClaimToken
          ) {
            return { count: 0 };
          }
          if (where.OR) {
            const orMatched = where.OR.some((clause) => {
              if (clause.reminderClaimedAt === null) {
                return row?.reminderClaimedAt === null;
              }
              if (clause.reminderClaimedAt && 'lte' in clause.reminderClaimedAt) {
                return (
                  row?.reminderClaimedAt !== null &&
                  row!.reminderClaimedAt.getTime() <= clause.reminderClaimedAt.lte.getTime()
                );
              }
              return false;
            });
            if (!orMatched) return { count: 0 };
          }

          row = { ...row, ...data };
          return { count: 1 };
        },
      ),
    },
  };
}

describe('ReminderProcessor (Hardened Claim & Crash Recovery)', () => {
  const leaseMs = 5 * 60 * 1000;
  let mailService: { isConfigured: jest.Mock; sendTaskReminder: jest.Mock };
  let calendarService: { generateTaskIcs: jest.Mock };
  let configService: ConfigService;

  beforeEach(() => {
    mailService = {
      isConfigured: jest.fn().mockReturnValue(true),
      sendTaskReminder: jest.fn().mockResolvedValue({ sent: true, skipped: false, messageId: 'm1' }),
    };
    calendarService = {
      generateTaskIcs: jest.fn().mockReturnValue('BEGIN:VCALENDAR\nEND:VCALENDAR'),
    };
    configService = new ConfigService({
      REMINDER_CLAIM_LEASE_MS: String(leaseMs),
    });
  });

  const makeJob = (data: ReminderJobPayload) =>
    ({ id: 'reminder-task-1', data, attemptsMade: 1 }) as unknown as Job<ReminderJobPayload>;

  const makeTask = (overrides: Partial<StatefulTaskRecord> = {}): StatefulTaskRecord => ({
    id: 'tsk_1',
    userId: 'u1',
    title: 'Technical Screen',
    description: 'System design round',
    done: false,
    dueAt: new Date(Date.now() + 3600_000),
    reminderSentAt: null,
    reminderClaimedAt: null,
    reminderClaimToken: null,
    reminderSyncPending: false,
    user: { id: 'u1', email: 'u@example.com', fullName: 'Alice' },
    application: {
      id: 'app_1',
      roleTitle: 'Senior Engineer',
      company: { id: 'cmp_1', name: 'Acme Corp' },
    },
    ...overrides,
  });

  it('1. prevents duplicate email when two workers attempt to claim the same task concurrently', async () => {
    const dueAt = new Date(Date.now() + 3600_000);
    const db = createStatefulTaskPrisma(makeTask({ dueAt }));
    let resolveSend!: () => void;
    mailService.sendTaskReminder.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSend = () => resolve({ sent: true, skipped: false, messageId: 'm1' });
        }),
    );

    const workerA = new ReminderProcessor(
      db as unknown as PrismaService,
      mailService as unknown as MailService,
      calendarService as unknown as CalendarService,
      configService,
    );
    const workerB = new ReminderProcessor(
      db as unknown as PrismaService,
      mailService as unknown as MailService,
      calendarService as unknown as CalendarService,
      configService,
    );

    const job = makeJob({ taskId: 'tsk_1', scheduledForDueAt: dueAt.toISOString() });
    const promiseA = workerA.process(job);
    const promiseB = workerB.process(job);

    // Wait until Worker A starts sending, then resolve SMTP delivery.
    await new Promise((r) => setTimeout(r, 15));
    resolveSend();

    const [resA, resB] = await Promise.all([promiseA, promiseB]);
    const statuses = [resA.status, resB.status].sort();
    expect(statuses).toEqual(['sent', 'skipped_active_claim']);
    expect(mailService.sendTaskReminder).toHaveBeenCalledTimes(1);
    expect(db.getRow()?.reminderSentAt).toBeInstanceOf(Date);
    expect(db.getRow()?.reminderClaimedAt).toBeNull();
    expect(db.getRow()?.reminderClaimToken).toBeNull();
  });

  it('2. fails to acquire an active unexpired claim held by another worker', async () => {
    const dueAt = new Date(Date.now() + 3600_000);
    const db = createStatefulTaskPrisma(
      makeTask({
        dueAt,
        reminderClaimedAt: new Date(Date.now() - 30_000),
        reminderClaimToken: 'active-owner-token',
      }),
    );

    const worker = new ReminderProcessor(
      db as unknown as PrismaService,
      mailService as unknown as MailService,
      calendarService as unknown as CalendarService,
      configService,
    );

    const res = await worker.process(
      makeJob({ taskId: 'tsk_1', scheduledForDueAt: dueAt.toISOString() }),
    );
    expect(res.status).toBe('skipped_active_claim');
    expect(mailService.sendTaskReminder).not.toHaveBeenCalled();
    expect(db.getRow()?.reminderClaimToken).toBe('active-owner-token');
  });

  it('3. acquires an expired claim and delivers reminder', async () => {
    const dueAt = new Date(Date.now() + 3600_000);
    const db = createStatefulTaskPrisma(
      makeTask({
        dueAt,
        reminderClaimedAt: new Date(Date.now() - leaseMs - 10_000),
        reminderClaimToken: 'crashed-worker-token',
      }),
    );

    const worker = new ReminderProcessor(
      db as unknown as PrismaService,
      mailService as unknown as MailService,
      calendarService as unknown as CalendarService,
      configService,
    );

    const res = await worker.process(
      makeJob({ taskId: 'tsk_1', scheduledForDueAt: dueAt.toISOString() }),
    );
    expect(res.status).toBe('sent');
    expect(mailService.sendTaskReminder).toHaveBeenCalledTimes(1);
    expect(db.getRow()?.reminderSentAt).toBeInstanceOf(Date);
    expect(db.getRow()?.reminderClaimedAt).toBeNull();
    expect(db.getRow()?.reminderClaimToken).toBeNull();
  });

  it('4. sets reminderSentAt ONLY after SMTP send succeeds', async () => {
    const dueAt = new Date(Date.now() + 3600_000);
    const db = createStatefulTaskPrisma(makeTask({ dueAt }));
    let sentAtDuringSmtpCall: Date | null = null;
    let claimedAtDuringSmtpCall: Date | null = null;

    mailService.sendTaskReminder.mockImplementation(async () => {
      const snapshot = db.getRow();
      sentAtDuringSmtpCall = snapshot?.reminderSentAt ?? null;
      claimedAtDuringSmtpCall = snapshot?.reminderClaimedAt ?? null;
      return { sent: true, skipped: false, messageId: 'm1' };
    });

    const worker = new ReminderProcessor(
      db as unknown as PrismaService,
      mailService as unknown as MailService,
      calendarService as unknown as CalendarService,
      configService,
    );

    const res = await worker.process(
      makeJob({ taskId: 'tsk_1', scheduledForDueAt: dueAt.toISOString() }),
    );
    expect(res.status).toBe('sent');
    expect(sentAtDuringSmtpCall).toBeNull();
    expect(claimedAtDuringSmtpCall).toBeInstanceOf(Date);
    expect(db.getRow()?.reminderSentAt).toBeInstanceOf(Date);
    expect(db.getRow()?.reminderClaimedAt).toBeNull();
  });

  it('5. releases current worker claim and marks reminderSyncPending=true on SMTP failure so retry succeeds', async () => {
    const dueAt = new Date(Date.now() + 3600_000);
    const db = createStatefulTaskPrisma(makeTask({ dueAt }));
    mailService.sendTaskReminder
      .mockRejectedValueOnce(new Error('SMTP timeout'))
      .mockResolvedValueOnce({ sent: true, skipped: false, messageId: 'm2' });

    const worker = new ReminderProcessor(
      db as unknown as PrismaService,
      mailService as unknown as MailService,
      calendarService as unknown as CalendarService,
      configService,
    );
    const job = makeJob({ taskId: 'tsk_1', scheduledForDueAt: dueAt.toISOString() });

    await expect(worker.process(job)).rejects.toThrow('SMTP timeout');
    expect(db.getRow()?.reminderSentAt).toBeNull();
    expect(db.getRow()?.reminderClaimedAt).toBeNull();
    expect(db.getRow()?.reminderClaimToken).toBeNull();
    expect(db.getRow()?.reminderSyncPending).toBe(true);

    const retryRes = await worker.process(job);
    expect(retryRes.status).toBe('sent');
    expect(db.getRow()?.reminderSentAt).toBeInstanceOf(Date);
    expect(db.getRow()?.reminderSyncPending).toBe(false);
  });

  it('6. simulates worker crash after claim acquisition followed by lease expiry and recovery', async () => {
    const dueAt = new Date(Date.now() + 3600_000);
    const db = createStatefulTaskPrisma(makeTask({ dueAt }));

    const crashingWorker = new ReminderProcessor(
      db as unknown as PrismaService,
      {
        isConfigured: () => true,
        sendTaskReminder: () => new Promise(() => undefined), // Never resolves (simulates process crash before DB release)
      } as unknown as MailService,
      calendarService as unknown as CalendarService,
      new ConfigService({ REMINDER_CLAIM_LEASE_MS: '50' }),
    );

    void crashingWorker.process(
      makeJob({ taskId: 'tsk_1', scheduledForDueAt: dueAt.toISOString() }),
    );
    await new Promise((r) => setTimeout(r, 15));
    expect(db.getRow()?.reminderClaimedAt).toBeInstanceOf(Date);
    expect(db.getRow()?.reminderSentAt).toBeNull();

    // Wait for lease to expire
    await new Promise((r) => setTimeout(r, 60));

    const recoveryWorker = new ReminderProcessor(
      db as unknown as PrismaService,
      mailService as unknown as MailService,
      calendarService as unknown as CalendarService,
      new ConfigService({ REMINDER_CLAIM_LEASE_MS: '50' }),
    );

    const res = await recoveryWorker.process(
      makeJob({ taskId: 'tsk_1', scheduledForDueAt: dueAt.toISOString() }),
    );
    expect(res.status).toBe('sent');
    expect(db.getRow()?.reminderSentAt).toBeInstanceOf(Date);
  });

  it('7. prevents a stale worker from clearing a newer worker claim after lease takeover', async () => {
    const dueAt = new Date(Date.now() + 3600_000);
    const db = createStatefulTaskPrisma(makeTask({ dueAt }));

    let rejectStaleSmtp!: (err: Error) => void;
    let resolveNewerSmtp!: () => void;

    const staleWorker = new ReminderProcessor(
      db as unknown as PrismaService,
      {
        isConfigured: () => true,
        sendTaskReminder: () =>
          new Promise((_, reject) => {
            rejectStaleSmtp = reject;
          }),
      } as unknown as MailService,
      calendarService as unknown as CalendarService,
      new ConfigService({ REMINDER_CLAIM_LEASE_MS: '30' }),
    );

    const newerWorker = new ReminderProcessor(
      db as unknown as PrismaService,
      {
        isConfigured: () => true,
        sendTaskReminder: () =>
          new Promise((resolve) => {
            resolveNewerSmtp = () => resolve({ sent: true, skipped: false, messageId: 'new' });
          }),
      } as unknown as MailService,
      calendarService as unknown as CalendarService,
      new ConfigService({ REMINDER_CLAIM_LEASE_MS: '30' }),
    );

    const job = makeJob({ taskId: 'tsk_1', scheduledForDueAt: dueAt.toISOString() });
    const stalePromise = staleWorker.process(job);

    // Wait past 30ms lease expiry so newerWorker acquires a new claim token
    await new Promise((r) => setTimeout(r, 50));
    const newerPromise = newerWorker.process(job);
    await new Promise((r) => setTimeout(r, 10));

    const activeToken = db.getRow()?.reminderClaimToken;
    expect(activeToken).toBeTruthy();

    // Stale worker now fails and attempts releaseOwnedClaim; newer claim MUST remain intact
    rejectStaleSmtp(new Error('Stale SMTP socket closed'));
    await expect(stalePromise).rejects.toThrow('Stale SMTP socket closed');

    expect(db.getRow()?.reminderClaimToken).toBe(activeToken);
    expect(db.getRow()?.reminderClaimedAt).toBeInstanceOf(Date);

    // Newer worker completes normally
    resolveNewerSmtp();
    const newerRes = await newerPromise;
    expect(newerRes.status).toBe('sent');
    expect(db.getRow()?.reminderSentAt).toBeInstanceOf(Date);
  });

  it('8. skips completed task without claiming or sending', async () => {
    const db = createStatefulTaskPrisma(makeTask({ done: true }));
    const worker = new ReminderProcessor(
      db as unknown as PrismaService,
      mailService as unknown as MailService,
      calendarService as unknown as CalendarService,
      configService,
    );

    const res = await worker.process(makeJob({ taskId: 'tsk_1' }));
    expect(res.status).toBe('skipped_completed');
    expect(mailService.sendTaskReminder).not.toHaveBeenCalled();
  });

  it('9. invalidates old scheduled job when task dueAt changed', async () => {
    const originalDue = new Date(Date.now() + 3600_000);
    const updatedDue = new Date(Date.now() + 7200_000);
    const db = createStatefulTaskPrisma(makeTask({ dueAt: updatedDue }));

    const worker = new ReminderProcessor(
      db as unknown as PrismaService,
      mailService as unknown as MailService,
      calendarService as unknown as CalendarService,
      configService,
    );

    const res = await worker.process(
      makeJob({ taskId: 'tsk_1', scheduledForDueAt: originalDue.toISOString() }),
    );
    expect(res.status).toBe('skipped_stale_schedule');
    expect(mailService.sendTaskReminder).not.toHaveBeenCalled();
  });

  it('10. skips already-sent task without sending duplicate', async () => {
    const dueAt = new Date(Date.now() + 3600_000);
    const db = createStatefulTaskPrisma(
      makeTask({ dueAt, reminderSentAt: new Date() }),
    );
    const worker = new ReminderProcessor(
      db as unknown as PrismaService,
      mailService as unknown as MailService,
      calendarService as unknown as CalendarService,
      configService,
    );

    const res = await worker.process(
      makeJob({ taskId: 'tsk_1', scheduledForDueAt: dueAt.toISOString() }),
    );
    expect(res.status).toBe('skipped_already_sent');
    expect(mailService.sendTaskReminder).not.toHaveBeenCalled();
  });

  it('11. skips when SMTP is unconfigured without acquiring claim or setting reminderSentAt', async () => {
    const dueAt = new Date(Date.now() + 3600_000);
    const db = createStatefulTaskPrisma(makeTask({ dueAt }));
    mailService.isConfigured.mockReturnValue(false);

    const worker = new ReminderProcessor(
      db as unknown as PrismaService,
      mailService as unknown as MailService,
      calendarService as unknown as CalendarService,
      configService,
    );

    const res = await worker.process(
      makeJob({ taskId: 'tsk_1', scheduledForDueAt: dueAt.toISOString() }),
    );
    expect(res.status).toBe('skipped_smtp_unconfigured');
    expect(mailService.sendTaskReminder).not.toHaveBeenCalled();
    expect(db.getRow()?.reminderSentAt).toBeNull();
    expect(db.getRow()?.reminderClaimedAt).toBeNull();
  });
});
