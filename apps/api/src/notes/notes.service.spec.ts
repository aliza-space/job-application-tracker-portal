import { NotFoundException } from '@nestjs/common';
import { CompaniesService } from '../companies/companies.service';
import { PrismaService } from '../prisma/prisma.service';
import { NotesService } from './notes.service';

describe('NotesService', () => {
  let service: NotesService;
  let prisma: {
    $transaction: jest.Mock;
    application: { findFirst: jest.Mock };
    note: {
      create: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      findFirst: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };
  let companiesService: { assertOwnership: jest.Mock };

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn(async (arg: unknown) =>
        Array.isArray(arg) ? Promise.all(arg) : arg,
      ),
      application: {
        findFirst: jest.fn().mockResolvedValue({ id: 'app_1' }),
      },
      note: {
        create: jest.fn().mockResolvedValue({ id: 'nte_1', content: 'Prep notes' }),
        findMany: jest.fn().mockResolvedValue([{ id: 'nte_1', content: 'Prep notes' }]),
        count: jest.fn().mockResolvedValue(1),
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: 'nte_1', content: 'Updated note' }),
        delete: jest.fn().mockResolvedValue({ id: 'nte_1' }),
      },
    };
    companiesService = {
      assertOwnership: jest.fn().mockResolvedValue(undefined),
    };
    service = new NotesService(
      prisma as unknown as PrismaService,
      companiesService as unknown as CompaniesService,
    );
  });

  it('creates note after verifying application and company ownership', async () => {
    const res = await service.create('usr_1', {
      title: 'Debrief',
      content: 'Great discussion',
      applicationId: 'app_1',
      companyId: 'cmp_1',
    });

    expect(prisma.application.findFirst).toHaveBeenCalledWith({
      where: { id: 'app_1', userId: 'usr_1' },
      select: { id: true },
    });
    expect(companiesService.assertOwnership).toHaveBeenCalledWith('usr_1', 'cmp_1');
    expect(res.id).toBe('nte_1');
  });

  it('rejects note creation when linked application or company belongs to another user', async () => {
    prisma.application.findFirst.mockResolvedValue(null);

    await expect(
      service.create('usr_1', { content: 'Test', applicationId: 'app_other' }),
    ).rejects.toThrow(NotFoundException);

    prisma.application.findFirst.mockResolvedValue({ id: 'app_1' });
    companiesService.assertOwnership.mockRejectedValue(new NotFoundException('Not found'));

    await expect(
      service.create('usr_1', { content: 'Test', companyId: 'cmp_other' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('filters notes by applicationId, companyId, search, and paginates', async () => {
    const res = await service.findAll('usr_1', {
      page: 1,
      limit: 10,
      applicationId: 'app_1',
      companyId: 'cmp_1',
      search: 'system',
    });

    expect(prisma.note.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: 'usr_1',
          applicationId: 'app_1',
          companyId: 'cmp_1',
          OR: expect.any(Array),
        }),
      }),
    );
    expect(res.meta).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });
  });

  it('enforces ownership on findOne, update, and delete', async () => {
    prisma.note.findFirst.mockResolvedValue(null);

    await expect(service.findOne('usr_other', 'nte_1')).rejects.toThrow(NotFoundException);
    await expect(service.update('usr_other', 'nte_1', { content: 'Hack' })).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.remove('usr_other', 'nte_1')).rejects.toThrow(NotFoundException);

    prisma.note.findFirst.mockResolvedValue({ id: 'nte_1' });
    const updated = await service.update('usr_1', 'nte_1', { content: 'Updated note' });
    expect(updated.content).toBe('Updated note');

    const deleted = await service.remove('usr_1', 'nte_1');
    expect(deleted).toEqual({ id: 'nte_1', deleted: true });
  });
});
