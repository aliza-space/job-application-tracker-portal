import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import {
  getReminderJobId,
  REMINDER_JOB_NAME,
  REMINDER_LEAD_TIME_MS,
  REMINDERS_QUEUE,
} from './queue.constants';

export interface ReminderTaskSnapshot {
  id: string;
  userId: string;
  done: boolean;
  dueAt: Date | null;
  reminderSentAt?: Date | null;
}

export interface ReminderSyncResult {
  status:
    | 'scheduled'
    | 'cancelled'
    | 'skipped_overdue'
    | 'skipped_completed'
    | 'skipped_no_due_date'
    | 'skipped_already_sent'
    | 'sync_failed';
  jobId?: string;
  delayMs?: number;
}

const ACTIVE_OR_PENDING_STATES = new Set([
  'waiting',
  'delayed',
  'active',
  'prioritized',
  'waiting-children',
]);

@Injectable()
export class RemindersQueueService {
  private readonly logger = new Logger(RemindersQueueService.name);

  constructor(
    @InjectQueue(REMINDERS_QUEUE) private readonly remindersQueue: Queue,
    private readonly prisma: PrismaService,
  ) {}

  async syncTaskReminder(task: ReminderTaskSnapshot): Promise<ReminderSyncResult> {
    if (task.done) {
      await this.cancelReminder(task.id);
      await this.markSyncPending(task.id, false);
      return { status: 'skipped_completed' };
    }

    if (!task.dueAt) {
      await this.cancelReminder(task.id);
      await this.markSyncPending(task.id, false);
      return { status: 'skipped_no_due_date' };
    }

    if (task.reminderSentAt) {
      await this.cancelReminder(task.id);
      await this.markSyncPending(task.id, false);
      return { status: 'skipped_already_sent' };
    }

    const nowMs = Date.now();
    const dueMs = task.dueAt.getTime();

    if (dueMs <= nowMs) {
      await this.cancelReminder(task.id);
      await this.markSyncPending(task.id, false);
      return { status: 'skipped_overdue' };
    }

    const remindAtMs = dueMs - REMINDER_LEAD_TIME_MS;
    const delayMs = Math.max(0, remindAtMs - nowMs);
    const jobId = getReminderJobId(task.id);

    try {
      const existing = await this.remindersQueue.getJob(jobId);
      if (existing) {
        const state = typeof existing.getState === 'function' ? await existing.getState() : 'delayed';
        if (state === 'active') {
          this.logger.warn(
            `Existing reminder job "${jobId}" is active during reschedule; marking reminderSyncPending=true for follow-up reconciliation.`,
          );
          await this.markSyncPending(task.id, true);
          return { status: 'sync_failed', jobId };
        }
        await existing.remove();
      }

      await this.remindersQueue.add(
        REMINDER_JOB_NAME,
        {
          taskId: task.id,
          userId: task.userId,
          scheduledForDueAt: task.dueAt.toISOString(),
        },
        {
          jobId,
          delay: delayMs,
          attempts: 5,
          backoff: {
            type: 'exponential',
            delay: 5000,
          },
        },
      );

      await this.markSyncPending(task.id, false);
      return { status: 'scheduled', jobId, delayMs };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown queue error';
      this.logger.error(
        `Failed to schedule reminder for task "${task.id}". Marked reminderSyncPending=true for reconciliation. Error: ${message}`,
      );
      await this.markSyncPending(task.id, true);
      return { status: 'sync_failed', jobId };
    }
  }

  async cancelReminder(taskId: string): Promise<boolean> {
    const jobId = getReminderJobId(taskId);
    try {
      const existing = await this.remindersQueue.getJob(jobId);
      if (existing) {
        const state = typeof existing.getState === 'function' ? await existing.getState() : 'delayed';
        if (state !== 'active') {
          await existing.remove();
        }
      }
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown queue error';
      this.logger.warn(
        `Failed to cancel reminder job "${jobId}" in Redis (PostgreSQL remains authoritative): ${message}`,
      );
      return false;
    }
  }

  async cancelRemindersForTasks(taskIds: string[]): Promise<void> {
    for (const taskId of taskIds) {
      await this.cancelReminder(taskId);
    }
  }

  async hasPendingJob(taskId: string): Promise<boolean> {
    const jobId = getReminderJobId(taskId);
    try {
      const job = await this.remindersQueue.getJob(jobId);
      if (!job) {
        return false;
      }
      if (typeof job.getState === 'function') {
        const state = await job.getState();
        return ACTIVE_OR_PENDING_STATES.has(state);
      }
      return true;
    } catch {
      return false;
    }
  }

  private async markSyncPending(taskId: string, pending: boolean): Promise<void> {
    try {
      await this.prisma.task.updateMany({
        where: { id: taskId },
        data: { reminderSyncPending: pending },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown Prisma error';
      this.logger.warn(`Failed to update reminderSyncPending for task "${taskId}": ${message}`);
    }
  }
}
