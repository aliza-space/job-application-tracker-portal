import { randomUUID } from 'node:crypto';
import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';
import { CalendarService } from '../calendar/calendar.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEFAULT_REMINDER_CLAIM_LEASE_MS,
  REMINDERS_QUEUE,
} from '../queue/queue.constants';

export interface ReminderJobPayload {
  taskId: string;
  userId?: string;
  scheduledForDueAt?: string;
}

export interface ReminderProcessResult {
  status:
    | 'sent'
    | 'skipped_missing'
    | 'skipped_completed'
    | 'skipped_no_due_date'
    | 'skipped_overdue'
    | 'skipped_stale_schedule'
    | 'skipped_already_sent'
    | 'skipped_active_claim'
    | 'skipped_smtp_unconfigured';
}

@Injectable()
@Processor(REMINDERS_QUEUE)
export class ReminderProcessor extends WorkerHost {
  private readonly logger = new Logger(ReminderProcessor.name);
  private readonly claimLeaseMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly calendarService: CalendarService,
    configService?: ConfigService,
  ) {
    super();
    const configuredLease = Number(configService?.get('REMINDER_CLAIM_LEASE_MS'));
    this.claimLeaseMs =
      Number.isFinite(configuredLease) && configuredLease > 0
        ? configuredLease
        : DEFAULT_REMINDER_CLAIM_LEASE_MS;
  }

  async process(job: Job<ReminderJobPayload>): Promise<ReminderProcessResult> {
    const { taskId, scheduledForDueAt } = job.data;

    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
          },
        },
        application: {
          select: {
            id: true,
            roleTitle: true,
            company: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    });

    if (!task) {
      this.logger.log(`Task "${taskId}" no longer exists; skipping reminder job "${job.id}".`);
      return { status: 'skipped_missing' };
    }

    if (task.done) {
      this.logger.log(`Task "${taskId}" is already completed; skipping reminder.`);
      return { status: 'skipped_completed' };
    }

    if (!task.dueAt) {
      this.logger.log(`Task "${taskId}" has no due date; skipping reminder.`);
      return { status: 'skipped_no_due_date' };
    }

    if (task.dueAt.getTime() <= Date.now()) {
      this.logger.log(`Task "${taskId}" is already overdue; skipping reminder.`);
      return { status: 'skipped_overdue' };
    }

    if (scheduledForDueAt && task.dueAt.toISOString() !== scheduledForDueAt) {
      this.logger.log(
        `Reminder job "${job.id}" is stale (scheduled for ${scheduledForDueAt}, task dueAt is ${task.dueAt.toISOString()}); skipping.`,
      );
      return { status: 'skipped_stale_schedule' };
    }

    if (task.reminderSentAt) {
      this.logger.log(
        `Reminder already sent for task "${taskId}" at ${task.reminderSentAt.toISOString()}; skipping duplicate.`,
      );
      return { status: 'skipped_already_sent' };
    }

    if (!this.mailService.isConfigured()) {
      this.logger.warn(
        `SMTP is not configured; skipping reminder email for task "${task.id}" without marking reminderSentAt or acquiring a claim.`,
      );
      return { status: 'skipped_smtp_unconfigured' };
    }

    const now = new Date();
    const leaseCutoff = new Date(now.getTime() - this.claimLeaseMs);
    const claimToken = randomUUID();

    // Acquire a time-bounded lease atomically; expired leases can be taken over safely.
    const claim = await this.prisma.task.updateMany({
      where: {
        id: task.id,
        done: false,
        reminderSentAt: null,
        dueAt: task.dueAt,
        OR: [{ reminderClaimedAt: null }, { reminderClaimedAt: { lte: leaseCutoff } }],
      },
      data: {
        reminderClaimedAt: now,
        reminderClaimToken: claimToken,
      },
    });

    if (claim.count === 0) {
      this.logger.log(
        `Reminder for task "${task.id}" is already claimed by an active worker or no longer eligible; skipping.`,
      );
      return { status: 'skipped_active_claim' };
    }

    try {
      const icsContent = this.calendarService.generateTaskIcs(task);

      const delivery = await this.mailService.sendTaskReminder({
        to: task.user.email,
        recipientName: task.user.fullName,
        taskId: task.id,
        taskTitle: task.title,
        taskDescription: task.description,
        dueAt: task.dueAt,
        companyName: task.application?.company?.name ?? null,
        roleTitle: task.application?.roleTitle ?? null,
        icsContent,
      });

      if (delivery.skipped) {
        await this.releaseOwnedClaim(task.id, claimToken, false);
        return { status: 'skipped_smtp_unconfigured' };
      }

      const finalized = await this.prisma.task.updateMany({
        where: {
          id: task.id,
          reminderClaimToken: claimToken,
        },
        data: {
          reminderSentAt: new Date(),
          reminderClaimedAt: null,
          reminderClaimToken: null,
          reminderSyncPending: false,
        },
      });

      if (finalized.count === 0) {
        this.logger.warn(
          `Reminder email sent for task "${task.id}", but claim token "${claimToken}" was superseded before DB acknowledgment.`,
        );
      } else {
        this.logger.log(`Delivered reminder email for task "${task.id}".`);
      }

      return { status: 'sent' };
    } catch (error) {
      await this.releaseOwnedClaim(task.id, claimToken, true);
      throw error;
    }
  }

  private async releaseOwnedClaim(
    taskId: string,
    claimToken: string,
    syncPending: boolean,
  ): Promise<void> {
    try {
      // Compare-and-set on reminderClaimToken ensures a stale worker cannot clear a newer worker's claim.
      await this.prisma.task.updateMany({
        where: {
          id: taskId,
          reminderClaimToken: claimToken,
        },
        data: {
          reminderClaimedAt: null,
          reminderClaimToken: null,
          reminderSyncPending: syncPending,
        },
      });
    } catch (releaseError) {
      const message =
        releaseError instanceof Error ? releaseError.message : 'Unknown error';
      this.logger.error(
        `Failed to release owned reminder claim for task "${taskId}": ${message}`,
      );
    }
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<ReminderJobPayload> | undefined, error: Error): void {
    this.logger.error(
      `Reminder job "${job?.id ?? 'unknown'}" (task=${job?.data?.taskId ?? 'unknown'}, attempts=${job?.attemptsMade ?? 0}) failed: ${error.message}`,
    );
  }
}
