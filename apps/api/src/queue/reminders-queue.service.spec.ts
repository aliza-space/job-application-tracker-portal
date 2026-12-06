import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { getReminderJobId, REMINDER_JOB_NAME, REMINDER_LEAD_TIME_MS } from './queue.constants';
import { RemindersQueueService } from './reminders-queue.service';

describe('RemindersQueueService', () => {
  let service: RemindersQueueService;
  let queue: {
    getJob: jest.Mock;
    add: jest.Mock;
  };
  let prisma: {
    task: {
      updateMany: jest.Mock;
    };
  };

  beforeEach(() => {
    queue = {
      getJob: jest.fn().mockResolvedValue(null),
      add: jest.fn().mockResolvedValue({ id: 'job_1' }),
    };
    prisma = {
      task: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    service = new RemindersQueueService(
      queue as unknown as Queue,
      prisma as unknown as PrismaService,
    );
  });

  it('schedules reminder 30 minutes before dueAt with deterministic jobId and backoff', async () => {
    const dueAt = new Date(Date.now() + 60 * 60 * 1000);
    const result = await service.syncTaskReminder({
      id: 'tsk_1',
      userId: 'usr_1',
      done: false,
      dueAt,
    });

    expect(result.status).toBe('scheduled');
    expect(result.jobId).toBe(getReminderJobId('tsk_1'));
    expect(result.delayMs).toBeGreaterThan(25 * 60 * 1000);
    expect(result.delayMs).toBeLessThanOrEqual(REMINDER_LEAD_TIME_MS + 1000);

    expect(queue.add).toHaveBeenCalledWith(
      REMINDER_JOB_NAME,
      expect.objectContaining({ taskId: 'tsk_1', userId: 'usr_1' }),
      expect.objectContaining({
        jobId: 'reminder-task-tsk_1',
        attempts: 5,
        backoff: { type: 'exponential', delay: 5000 },
      }),
    );
  });

  it('prevents duplicate jobs by removing existing job before rescheduling', async () => {
    const removeMock = jest.fn().mockResolvedValue(undefined);
    queue.getJob.mockResolvedValue({ remove: removeMock });

    const dueAt = new Date(Date.now() + 90 * 60 * 1000);
    const result = await service.syncTaskReminder({
      id: 'tsk_dup',
      userId: 'usr_1',
      done: false,
      dueAt,
    });

    expect(result.status).toBe('scheduled');
    expect(removeMock).toHaveBeenCalledTimes(1);
    expect(queue.add).toHaveBeenCalledTimes(1);
  });

  it('cancels pending reminder when task is completed', async () => {
    const removeMock = jest.fn().mockResolvedValue(undefined);
    queue.getJob.mockResolvedValue({ remove: removeMock });

    const result = await service.syncTaskReminder({
      id: 'tsk_done',
      userId: 'usr_1',
      done: true,
      dueAt: new Date(Date.now() + 60 * 60 * 1000),
    });

    expect(result.status).toBe('skipped_completed');
    expect(removeMock).toHaveBeenCalledTimes(1);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('skips scheduling and cancels old job when task is overdue', async () => {
    const removeMock = jest.fn().mockResolvedValue(undefined);
    queue.getJob.mockResolvedValue({ remove: removeMock });

    const result = await service.syncTaskReminder({
      id: 'tsk_past',
      userId: 'usr_1',
      done: false,
      dueAt: new Date(Date.now() - 60 * 1000),
    });

    expect(result.status).toBe('skipped_overdue');
    expect(removeMock).toHaveBeenCalledTimes(1);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('marks reminderSyncPending=true in PostgreSQL if Redis scheduling fails', async () => {
    queue.add.mockRejectedValue(new Error('Redis connection refused'));

    const result = await service.syncTaskReminder({
      id: 'tsk_outage',
      userId: 'usr_1',
      done: false,
      dueAt: new Date(Date.now() + 60 * 60 * 1000),
    });

    expect(result.status).toBe('sync_failed');
    expect(prisma.task.updateMany).toHaveBeenCalledWith({
      where: { id: 'tsk_outage' },
      data: { reminderSyncPending: true },
    });
  });
});
