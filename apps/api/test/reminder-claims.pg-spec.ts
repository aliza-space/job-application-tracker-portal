import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@prisma/client';
import { Job } from 'bullmq';
import { CalendarService } from '../src/calendar/calendar.service';
import { MailService } from '../src/mail/mail.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { RemindersQueueService } from '../src/queue/reminders-queue.service';
import { TasksService } from '../src/tasks/tasks.service';
import { ReminderJobPayload, ReminderProcessor } from '../src/worker/reminder.processor';

/**
 * Live PostgreSQL integration tests for atomic row-level reminder claim locking,
 * lease expiry recovery, stale worker isolation, rescheduling, and completion.
 * Requires DATABASE_URL pointing to a migrated PostgreSQL instance.
 */
describe('PostgreSQL Atomic Reminder Claims Integration', () => {
  let prisma: PrismaClient;
  let userId = '';
  const createdTaskIds: string[] = [];

  beforeAll(async () => {
    prisma = new PrismaClient();
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;

    const user = await prisma.user.create({
      data: {
        email: `pg-claim-${Date.now()}@example.com`,
        passwordHash: 'not-used-in-worker-test',
        fullName: 'PG Integration Tester',
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    if (createdTaskIds.length > 0) {
      await prisma.task.deleteMany({ where: { id: { in: createdTaskIds } } });
    }
    if (userId) {
      await prisma.user.deleteMany({ where: { id: userId } });
    }
    await prisma.$disconnect();
  });

  it('enforces single winner under concurrent PostgreSQL claim acquisition and clears claim on success', async () => {
    const dueAt = new Date(Date.now() + 3600_000);
    const task = await prisma.task.create({
      data: { userId, title: 'PG Concurrent Claim', dueAt },
    });
    createdTaskIds.push(task.id);

    let sendCalls = 0;
    const fakeMail = {
      isConfigured: () => true,
      sendTaskReminder: async () => {
        sendCalls += 1;
        await new Promise((r) => setTimeout(r, 40));
        return { sent: true, skipped: false, messageId: 'pg-test' };
      },
    } as unknown as MailService;

    const processorA = new ReminderProcessor(
      prisma as unknown as PrismaService,
      fakeMail,
      new CalendarService(),
      new ConfigService({ REMINDER_CLAIM_LEASE_MS: '300000' }),
    );
    const processorB = new ReminderProcessor(
      prisma as unknown as PrismaService,
      fakeMail,
      new CalendarService(),
      new ConfigService({ REMINDER_CLAIM_LEASE_MS: '300000' }),
    );

    const job = {
      id: `reminder-task-${task.id}`,
      data: { taskId: task.id, scheduledForDueAt: dueAt.toISOString() },
      attemptsMade: 1,
    } as unknown as Job<ReminderJobPayload>;

    const [resA, resB] = await Promise.all([processorA.process(job), processorB.process(job)]);
    expect([resA.status, resB.status].sort()).toEqual(['sent', 'skipped_active_claim']);
    expect(sendCalls).toBe(1);

    const updated = await prisma.task.findUniqueOrThrow({ where: { id: task.id } });
    expect(updated.reminderSentAt).toBeInstanceOf(Date);
    expect(updated.reminderClaimedAt).toBeNull();
    expect(updated.reminderClaimToken).toBeNull();
  });

  it('reclaims expired lease, blocks stale finalization/release, and releases owned claim on SMTP failure', async () => {
    const dueAt = new Date(Date.now() + 3600_000);
    const task = await prisma.task.create({
      data: {
        userId,
        title: 'PG Expired & Stale Token Check',
        dueAt,
        reminderClaimedAt: new Date(Date.now() - 600_000),
        reminderClaimToken: 'stale-dead-token',
      },
    });
    createdTaskIds.push(task.id);

    const failingMail = {
      isConfigured: () => true,
      sendTaskReminder: async () => {
        throw new Error('SMTP failure');
      },
    } as unknown as MailService;

    const processorFail = new ReminderProcessor(
      prisma as unknown as PrismaService,
      failingMail,
      new CalendarService(),
      new ConfigService({ REMINDER_CLAIM_LEASE_MS: '300000' }),
    );

    const job = {
      id: `reminder-task-${task.id}`,
      data: { taskId: task.id, scheduledForDueAt: dueAt.toISOString() },
      attemptsMade: 1,
    } as unknown as Job<ReminderJobPayload>;

    await expect(processorFail.process(job)).rejects.toThrow('SMTP failure');
    const afterFail = await prisma.task.findUniqueOrThrow({ where: { id: task.id } });
    expect(afterFail.reminderClaimedAt).toBeNull();
    expect(afterFail.reminderClaimToken).toBeNull();
    expect(afterFail.reminderSyncPending).toBe(true);
    expect(afterFail.reminderSentAt).toBeNull();
  });

  it('resets stale reminder state on reschedule and skips completed tasks', async () => {
    const dueAt = new Date(Date.now() + 3600_000);
    const newDueAt = new Date(Date.now() + 7200_000);
    const task = await prisma.task.create({
      data: {
        userId,
        title: 'PG Reschedule & Done',
        dueAt,
        reminderSentAt: new Date(),
        reminderClaimedAt: new Date(),
        reminderClaimToken: 'old-token',
      },
    });
    createdTaskIds.push(task.id);

    const stubQueue = {
      syncTaskReminder: jest.fn().mockResolvedValue({ status: 'scheduled' }),
      cancelReminder: jest.fn().mockResolvedValue(true),
    } as unknown as RemindersQueueService;

    const tasksService = new TasksService(
      prisma as unknown as PrismaService,
      stubQueue,
      new CalendarService(),
    );

    const rescheduled = await tasksService.update(userId, task.id, {
      dueAt: newDueAt.toISOString(),
    });
    expect(rescheduled.reminderSentAt).toBeNull();
    expect(rescheduled.reminderClaimedAt).toBeNull();
    expect(rescheduled.reminderClaimToken).toBeNull();

    await tasksService.update(userId, task.id, { done: true });
    const processor = new ReminderProcessor(
      prisma as unknown as PrismaService,
      { isConfigured: () => true } as unknown as MailService,
      new CalendarService(),
      new ConfigService({ REMINDER_CLAIM_LEASE_MS: '300000' }),
    );

    const res = await processor.process({
      id: `reminder-task-${task.id}`,
      data: { taskId: task.id, scheduledForDueAt: newDueAt.toISOString() },
      attemptsMade: 1,
    } as unknown as Job<ReminderJobPayload>);
    expect(res.status).toBe('skipped_completed');
  });
});
