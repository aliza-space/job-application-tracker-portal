import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { ApplicationOutcome, ApplicationStage } from '@prisma/client';
import { CompaniesService } from '../companies/companies.service';
import { ContactsService } from '../contacts/contacts.service';
import { PrismaService } from '../prisma/prisma.service';
import { RemindersQueueService } from '../queue/reminders-queue.service';
import { ApplicationsService } from './applications.service';

describe('ApplicationsService', () => {
  let service: ApplicationsService;
  let prisma: {
    $transaction: jest.Mock;
    application: {
      findFirst: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      create: jest.Mock;
      findUniqueOrThrow: jest.Mock;
    };
    stageHistory: {
      create: jest.Mock;
    };
    task: {
      findMany: jest.Mock;
    };
    applicationContact: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      delete: jest.Mock;
    };
  };
  let companiesService: { assertOwnership: jest.Mock };
  let contactsService: { assertOwnership: jest.Mock };
  let remindersQueueService: { cancelRemindersForTasks: jest.Mock };

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn(),
      application: {
        findFirst: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      stageHistory: {
        create: jest.fn(),
      },
      task: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      applicationContact: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ applicationId: 'app_1', contactId: 'cnt_1' }),
        delete: jest.fn().mockResolvedValue({ applicationId: 'app_1', contactId: 'cnt_1' }),
      },
    };
    prisma.$transaction.mockImplementation(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return arg(prisma);
      }
      return Promise.all(arg as Promise<unknown>[]);
    });

    companiesService = {
      assertOwnership: jest.fn().mockResolvedValue(undefined),
    };
    contactsService = {
      assertOwnership: jest.fn().mockResolvedValue(undefined),
    };
    remindersQueueService = {
      cancelRemindersForTasks: jest.fn().mockResolvedValue(undefined),
    };

    service = new ApplicationsService(
      prisma as unknown as PrismaService,
      companiesService as unknown as CompaniesService,
      contactsService as unknown as ContactsService,
      remindersQueueService as unknown as RemindersQueueService,
    );
  });

  it('rejects salaryMin > salaryMax on create', async () => {
    await expect(
      service.create('usr_1', {
        roleTitle: 'Engineer',
        salaryMin: 150000,
        salaryMax: 100000,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('blocks invalid stage transition and logs StageHistory on valid transition', async () => {
    prisma.application.findFirst.mockResolvedValue({
      id: 'app_1',
      userId: 'usr_1',
      stage: ApplicationStage.SAVED,
      outcome: ApplicationOutcome.ACTIVE,
      appliedAt: null,
    });

    await expect(
      service.updateStage('usr_1', 'app_1', { stage: ApplicationStage.ACCEPTED }),
    ).rejects.toThrow(BadRequestException);

    prisma.application.update.mockResolvedValue({ id: 'app_1', stage: ApplicationStage.APPLIED });
    prisma.application.findUniqueOrThrow.mockResolvedValue({
      id: 'app_1',
      stage: ApplicationStage.APPLIED,
      stageHistory: [{ fromStage: ApplicationStage.SAVED, toStage: ApplicationStage.APPLIED }],
    });

    const updated = await service.updateStage('usr_1', 'app_1', {
      stage: ApplicationStage.APPLIED,
      note: 'Applied via career page',
    });

    expect(prisma.stageHistory.create).toHaveBeenCalledWith({
      data: {
        applicationId: 'app_1',
        userId: 'usr_1',
        fromStage: ApplicationStage.SAVED,
        toStage: ApplicationStage.APPLIED,
        note: 'Applied via career page',
      },
    });
    expect(updated.stage).toBe(ApplicationStage.APPLIED);
  });

  it('throws NotFoundException when accessing another user application', async () => {
    prisma.application.findFirst.mockResolvedValue(null);

    await expect(service.findOne('usr_other', 'app_1')).rejects.toThrow(NotFoundException);
  });

  it('cancels linked task reminders when deleting an application', async () => {
    prisma.application.findFirst.mockResolvedValue({ id: 'app_1', userId: 'usr_1' });
    prisma.task.findMany.mockResolvedValue([{ id: 'tsk_1' }, { id: 'tsk_2' }]);
    prisma.application.delete.mockResolvedValue({ id: 'app_1' });

    const res = await service.remove('usr_1', 'app_1');

    expect(res).toEqual({ id: 'app_1', deleted: true });
    expect(remindersQueueService.cancelRemindersForTasks).toHaveBeenCalledWith(['tsk_1', 'tsk_2']);
  });

  it('prevents duplicate and cross-user application-contact associations and safely unlinks', async () => {
    prisma.application.findFirst.mockResolvedValue({ id: 'app_1', userId: 'usr_1' });
    prisma.applicationContact.findUnique.mockResolvedValueOnce({
      applicationId: 'app_1',
      contactId: 'cnt_1',
    });

    await expect(
      service.linkContact('usr_1', 'app_1', { contactId: 'cnt_1' }),
    ).rejects.toThrow(ConflictException);

    contactsService.assertOwnership.mockRejectedValueOnce(new NotFoundException('Contact not found'));
    await expect(
      service.linkContact('usr_1', 'app_1', { contactId: 'cnt_other' }),
    ).rejects.toThrow(NotFoundException);

    prisma.applicationContact.findUnique.mockResolvedValueOnce({
      applicationId: 'app_1',
      contactId: 'cnt_1',
    });
    const unlinked = await service.unlinkContact('usr_1', 'app_1', 'cnt_1');
    expect(unlinked).toEqual({ applicationId: 'app_1', contactId: 'cnt_1', deleted: true });
    expect(prisma.applicationContact.delete).toHaveBeenCalledTimes(1);
  });
});
