import { ConfigService } from '@nestjs/config';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { RemindersQueueService } from '../queue/reminders-queue.service';
import { RemindersReconciliationService } from './reminders-reconciliation.service';

describe('RemindersReconciliationService', () => {
  const leaseMs = 5 * 60 * 1000;
  let service: RemindersReconciliationService;
  let prisma: {
    task: {
      findMany: jest.Mock;
      updateMany: jest.Mock;
    };
  };
  let remindersQueueService: { hasPendingJob: jest.Mock; syncTaskReminder: jest.Mock };
  let mailService: { isConfigured: jest.Mock };

  beforeEach(() => {
    prisma = {
      task: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    remindersQueueService = {
      hasPendingJob: jest.fn().mockResolvedValue(false),
      syncTaskReminder: jest.fn().mockResolvedValue({ status: 'scheduled' }),
    };
    mailService = {
      isConfigured: jest.fn().mockReturnValue(true),
    };
    service = new RemindersReconciliationService(
      prisma as unknown as PrismaService,
      remindersQueueService as unknown as RemindersQueueService,
      mailService as unknown as MailService,
      new ConfigService({ REMINDER_CLAIM_LEASE_MS: String(leaseMs) }),
    );
  });

  it('pauses reconciliation when SMTP is not configured', async () => {
    mailService.isConfigured.mockReturnValue(false);

    const count = await service.reconcilePendingReminders();

    expect(count).toBe(0);
    expect(prisma.task.findMany).not.toHaveBeenCalled();
  });

  it('queries only unclaimed or expired-claim eligible tasks (excluding active claims)', async () => {
    await service.reconcilePendingReminders();

    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          done: false,
          reminderSentAt: null,
          dueAt: { gt: expect.any(Date) },
          OR: [
            { reminderClaimedAt: null },
            { reminderClaimedAt: { lte: expect.any(Date) } },
          ],
        }),
        take: 100,
      }),
    );
  });

  it('recovers expired claims via token CAS and re-enqueues them without disturbing active claims', async () => {
    const expiredClaimDate = new Date(Date.now() - leaseMs - 60_000);
    prisma.task.findMany.mockResolvedValue([
      {
        id: 'tsk_expired',
        userId: 'u1',
        done: false,
        dueAt: new Date(Date.now() + 3600_000),
        reminderSentAt: null,
        reminderClaimedAt: expiredClaimDate,
        reminderClaimToken: 'old-dead-token',
        reminderSyncPending: false,
      },
    ]);
    // Simulate job still in active/stalled or missing state
    remindersQueueService.hasPendingJob.mockResolvedValue(false);

    const count = await service.reconcilePendingReminders();

    expect(count).toBe(1);
    expect(prisma.task.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'tsk_expired',
        reminderSentAt: null,
        reminderClaimToken: 'old-dead-token',
        reminderClaimedAt: { lte: expect.any(Date) },
      },
      data: {
        reminderClaimedAt: null,
        reminderClaimToken: null,
        reminderSyncPending: true,
      },
    });
    expect(remindersQueueService.syncTaskReminder).toHaveBeenCalledTimes(1);
  });

  it('skips re-enqueueing if a newer worker already claimed the task concurrently (CAS count=0)', async () => {
    const expiredClaimDate = new Date(Date.now() - leaseMs - 60_000);
    prisma.task.findMany.mockResolvedValue([
      {
        id: 'tsk_raced',
        userId: 'u1',
        done: false,
        dueAt: new Date(Date.now() + 3600_000),
        reminderSentAt: null,
        reminderClaimedAt: expiredClaimDate,
        reminderClaimToken: 'old-dead-token',
        reminderSyncPending: false,
      },
    ]);
    prisma.task.updateMany.mockResolvedValue({ count: 0 });

    const count = await service.reconcilePendingReminders();

    expect(count).toBe(0);
    expect(remindersQueueService.syncTaskReminder).not.toHaveBeenCalled();
  });

  it('does not re-schedule an unclaimed task that already has an active/delayed BullMQ job', async () => {
    prisma.task.findMany.mockResolvedValue([
      {
        id: 'tsk_scheduled',
        userId: 'u1',
        done: false,
        dueAt: new Date(Date.now() + 3600_000),
        reminderSentAt: null,
        reminderClaimedAt: null,
        reminderClaimToken: null,
        reminderSyncPending: false,
      },
    ]);
    remindersQueueService.hasPendingJob.mockResolvedValue(true);

    const count = await service.reconcilePendingReminders();

    expect(count).toBe(0);
    expect(remindersQueueService.syncTaskReminder).not.toHaveBeenCalled();
  });

  it('advances cursor across cycles for backlogs exceeding 100 tasks without starvation', async () => {
    const batch1 = Array.from({ length: 100 }, (_, i) => ({
      id: `tsk_${String(i + 1).padStart(3, '0')}`,
      userId: 'u1',
      done: false,
      dueAt: new Date(Date.now() + (i + 10) * 60_000),
      reminderSentAt: null,
      reminderClaimedAt: null,
      reminderClaimToken: null,
      reminderSyncPending: true,
    }));
    const batch2 = Array.from({ length: 25 }, (_, i) => ({
      id: `tsk_${String(i + 101).padStart(3, '0')}`,
      userId: 'u1',
      done: false,
      dueAt: new Date(Date.now() + (i + 110) * 60_000),
      reminderSentAt: null,
      reminderClaimedAt: null,
      reminderClaimToken: null,
      reminderSyncPending: true,
    }));

    prisma.task.findMany
      .mockResolvedValueOnce(batch1)
      .mockResolvedValueOnce(batch2);

    const firstCount = await service.reconcilePendingReminders();
    expect(firstCount).toBe(100);
    expect(prisma.task.findMany).toHaveBeenNthCalledWith(
      1,
      expect.not.objectContaining({ cursor: expect.anything() }),
    );

    const secondCount = await service.reconcilePendingReminders();
    expect(secondCount).toBe(25);
    expect(prisma.task.findMany).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        cursor: { id: 'tsk_100' },
        skip: 1,
      }),
    );
  });
});
