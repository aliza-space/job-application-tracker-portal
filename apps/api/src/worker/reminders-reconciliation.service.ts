import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_REMINDER_CLAIM_LEASE_MS } from '../queue/queue.constants';
import { RemindersQueueService } from '../queue/reminders-queue.service';

const RECONCILE_BATCH_SIZE = 100;

@Injectable()
export class RemindersReconciliationService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(RemindersReconciliationService.name);
  private readonly claimLeaseMs: number;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private loggedSmtpPaused = false;
  private lastScannedTaskId: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly remindersQueueService: RemindersQueueService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {
    const configuredLease = Number(configService.get('REMINDER_CLAIM_LEASE_MS'));
    this.claimLeaseMs =
      Number.isFinite(configuredLease) && configuredLease > 0
        ? configuredLease
        : DEFAULT_REMINDER_CLAIM_LEASE_MS;
  }

  onApplicationBootstrap(): void {
    const intervalMs = Number(
      this.configService.get('REMINDER_RECONCILE_INTERVAL_MS') ?? 60000,
    );

    if (intervalMs > 0) {
      this.timer = setInterval(() => {
        void this.reconcilePendingReminders();
      }, intervalMs);
      this.timer.unref();
    }

    void this.reconcilePendingReminders();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Reconciles up to 100 eligible tasks per cycle using a rolling cursor over
   * (dueAt asc, id asc) so backlogs exceeding 100 tasks progress without starvation.
   * Tasks with active unexpired claims are excluded so concurrent execution cannot occur;
   * expired claims are cleared atomically via claimToken CAS and re-enqueued.
   */
  async reconcilePendingReminders(): Promise<number> {
    if (this.running) {
      return 0;
    }

    if (!this.mailService.isConfigured()) {
      if (!this.loggedSmtpPaused) {
        this.logger.warn(
          'SMTP_HOST is not configured; reminder reconciliation is paused to avoid re-queuing unsendable emails.',
        );
        this.loggedSmtpPaused = true;
      }
      return 0;
    }

    this.loggedSmtpPaused = false;
    this.running = true;
    let reconciledCount = 0;

    try {
      const now = new Date();
      const leaseCutoff = new Date(now.getTime() - this.claimLeaseMs);

      const candidates = await this.prisma.task.findMany({
        where: {
          done: false,
          dueAt: { gt: now },
          reminderSentAt: null,
          OR: [
            { reminderClaimedAt: null },
            { reminderClaimedAt: { lte: leaseCutoff } },
          ],
        },
        select: {
          id: true,
          userId: true,
          done: true,
          dueAt: true,
          reminderSentAt: true,
          reminderClaimedAt: true,
          reminderClaimToken: true,
          reminderSyncPending: true,
        },
        ...(this.lastScannedTaskId
          ? { cursor: { id: this.lastScannedTaskId }, skip: 1 }
          : {}),
        take: RECONCILE_BATCH_SIZE,
        orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
      });

      if (candidates.length === 0 && this.lastScannedTaskId !== null) {
        // Cursor reached the end of the dataset; wrap around to the start for the next cycle.
        this.lastScannedTaskId = null;
        return 0;
      }

      if (candidates.length === RECONCILE_BATCH_SIZE) {
        this.lastScannedTaskId = candidates[candidates.length - 1].id;
      } else {
        this.lastScannedTaskId = null;
      }

      for (const task of candidates) {
        let recoveredExpiredClaim = false;

        if (task.reminderClaimedAt && task.reminderClaimedAt.getTime() <= leaseCutoff.getTime()) {
          const cleared = await this.prisma.task.updateMany({
            where: {
              id: task.id,
              reminderSentAt: null,
              reminderClaimToken: task.reminderClaimToken,
              reminderClaimedAt: { lte: leaseCutoff },
            },
            data: {
              reminderClaimedAt: null,
              reminderClaimToken: null,
              reminderSyncPending: true,
            },
          });

          if (cleared.count === 0) {
            // A worker already acquired or finalized this task concurrently.
            continue;
          }
          recoveredExpiredClaim = true;
        }

        const hasJob = await this.remindersQueueService.hasPendingJob(task.id);
        if (recoveredExpiredClaim || task.reminderSyncPending || !hasJob) {
          const res = await this.remindersQueueService.syncTaskReminder(task);
          if (res.status === 'scheduled') {
            reconciledCount += 1;
          }
        }
      }

      if (reconciledCount > 0) {
        this.logger.log(`Reconciled ${reconciledCount} pending reminder job(s) from PostgreSQL.`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.logger.warn(`Reminder reconciliation cycle failed: ${message}`);
      this.lastScannedTaskId = null;
    } finally {
      this.running = false;
    }

    return reconciledCount;
  }
}
