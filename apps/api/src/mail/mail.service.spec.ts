import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { MailService } from './mail.service';

jest.mock('nodemailer');

describe('MailService', () => {
  const mockedCreateTransport = nodemailer.createTransport as jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('skips delivery and does not pretend email was sent when SMTP is not configured', async () => {
    const config = new ConfigService({});
    const service = new MailService(config);

    const res = await service.sendTaskReminder({
      to: 'alice@example.com',
      taskId: 'tsk_1',
      taskTitle: 'Follow up',
      dueAt: new Date('2026-12-10T15:00:00.000Z'),
    });

    expect(service.isConfigured()).toBe(false);
    expect(res).toEqual({
      sent: false,
      skipped: true,
      reason: 'SMTP_NOT_CONFIGURED',
    });
    expect(mockedCreateTransport).not.toHaveBeenCalled();
  });

  it('throws sanitized error when SMTP delivery fails without exposing password', async () => {
    const sendMailMock = jest.fn().mockRejectedValue(new Error('Connection timed out'));
    mockedCreateTransport.mockReturnValue({ sendMail: sendMailMock });

    const config = new ConfigService({
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '587',
      SMTP_USER: 'mailer',
      SMTP_PASSWORD: 'super_secret_smtp_password',
      MAIL_FROM: 'noreply@example.com',
    });
    const service = new MailService(config);

    await expect(
      service.sendTaskReminder({
        to: 'alice@example.com',
        taskId: 'tsk_1',
        taskTitle: 'Interview Prep',
        dueAt: new Date('2026-12-10T15:00:00.000Z'),
        companyName: 'Acme Corp',
        roleTitle: 'Backend Engineer',
      }),
    ).rejects.toThrow('SMTP delivery failed for task "tsk_1": Connection timed out');
  });
});
