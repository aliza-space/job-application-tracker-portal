import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

export interface ReminderEmailPayload {
  to: string;
  recipientName?: string | null;
  taskId: string;
  taskTitle: string;
  taskDescription?: string | null;
  dueAt: Date;
  companyName?: string | null;
  roleTitle?: string | null;
  icsContent?: string;
}

export interface SendMailResult {
  sent: boolean;
  skipped: boolean;
  reason?: string;
  messageId?: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  constructor(private readonly configService: ConfigService) {}

  isConfigured(): boolean {
    const host = this.configService.get<string>('SMTP_HOST')?.trim();
    return Boolean(host);
  }

  async sendTaskReminder(payload: ReminderEmailPayload): Promise<SendMailResult> {
    if (!this.isConfigured()) {
      this.logger.warn(
        `SMTP_HOST is not configured; skipping email delivery for task "${payload.taskId}".`,
      );
      return {
        sent: false,
        skipped: true,
        reason: 'SMTP_NOT_CONFIGURED',
      };
    }

    const from =
      this.configService.get<string>('MAIL_FROM')?.trim() || 'noreply@jobtracker.local';
    const dueUtc = payload.dueAt.toISOString();
    const contextParts: string[] = [];
    if (payload.roleTitle) contextParts.push(`Role: ${payload.roleTitle}`);
    if (payload.companyName) contextParts.push(`Company: ${payload.companyName}`);

    const textLines = [
      `Hello${payload.recipientName ? ` ${payload.recipientName}` : ''},`,
      '',
      `Reminder: "${payload.taskTitle}" is due at ${dueUtc}.`,
      ...(contextParts.length > 0 ? [contextParts.join(' | ')] : []),
      ...(payload.taskDescription ? ['', `Details: ${payload.taskDescription}`] : []),
      '',
      '— Job Application Tracker Portal',
    ];

    const transporter = this.getOrCreateTransporter();

    try {
      const info = await transporter.sendMail({
        from,
        to: payload.to,
        subject: `Task Reminder: ${payload.taskTitle}`,
        text: textLines.join('\n'),
        ...(payload.icsContent
          ? {
              attachments: [
                {
                  filename: `task-${payload.taskId}.ics`,
                  content: payload.icsContent,
                  contentType: 'text/calendar; charset=utf-8',
                },
              ],
            }
          : {}),
      });

      return {
        sent: true,
        skipped: false,
        messageId: info.messageId,
      };
    } catch (error) {
      const safeError = error instanceof Error ? error.message : 'Unknown SMTP error';
      this.logger.error(
        `Failed to deliver reminder email for task "${payload.taskId}" via SMTP: ${safeError}`,
      );
      throw new Error(`SMTP delivery failed for task "${payload.taskId}": ${safeError}`);
    }
  }

  private getOrCreateTransporter(): Transporter {
    if (this.transporter) {
      return this.transporter;
    }

    const host = this.configService.get<string>('SMTP_HOST')?.trim();
    const port = Number(this.configService.get('SMTP_PORT') ?? 587);
    const user = this.configService.get<string>('SMTP_USER')?.trim();
    const pass = this.configService.get<string>('SMTP_PASSWORD');

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      ...(user && pass ? { auth: { user, pass } } : {}),
    });

    return this.transporter;
  }
}
