import { NotFoundException } from '@nestjs/common';
import { CompaniesService } from '../companies/companies.service';
import { PrismaService } from '../prisma/prisma.service';
import { ContactsService } from './contacts.service';

describe('ContactsService', () => {
  let service: ContactsService;
  let prisma: {
    $transaction: jest.Mock;
    contact: {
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
      contact: {
        create: jest.fn().mockResolvedValue({ id: 'cnt_1', name: 'Taylor' }),
        findMany: jest.fn().mockResolvedValue([{ id: 'cnt_1', name: 'Taylor' }]),
        count: jest.fn().mockResolvedValue(1),
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: 'cnt_1', name: 'Taylor Updated' }),
        delete: jest.fn().mockResolvedValue({ id: 'cnt_1' }),
      },
    };
    companiesService = {
      assertOwnership: jest.fn().mockResolvedValue(undefined),
    };
    service = new ContactsService(
      prisma as unknown as PrismaService,
      companiesService as unknown as CompaniesService,
    );
  });

  it('creates contact after validating company ownership', async () => {
    const res = await service.create('usr_1', {
      name: 'Taylor',
      companyId: 'cmp_1',
      email: 'taylor@acme.com',
    });

    expect(companiesService.assertOwnership).toHaveBeenCalledWith('usr_1', 'cmp_1');
    expect(prisma.contact.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'usr_1',
          companyId: 'cmp_1',
          name: 'Taylor',
          email: 'taylor@acme.com',
        }),
      }),
    );
    expect(res.id).toBe('cnt_1');
  });

  it('rejects associating a contact with another user company', async () => {
    companiesService.assertOwnership.mockRejectedValue(new NotFoundException('Company not found'));

    await expect(
      service.create('usr_1', { name: 'Taylor', companyId: 'cmp_other' }),
    ).rejects.toThrow(NotFoundException);
    expect(prisma.contact.create).not.toHaveBeenCalled();
  });

  it('lists contacts with pagination, companyId, and search filters', async () => {
    const res = await service.findAll('usr_1', {
      page: 2,
      limit: 5,
      companyId: 'cmp_1',
      search: 'recruiter',
    });

    expect(prisma.contact.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 5,
        take: 5,
        where: expect.objectContaining({
          userId: 'usr_1',
          companyId: 'cmp_1',
          OR: expect.any(Array),
        }),
      }),
    );
    expect(res.meta).toEqual({ page: 2, limit: 5, total: 1, totalPages: 1 });
  });

  it('enforces ownership on findOne, update, and delete', async () => {
    prisma.contact.findFirst.mockResolvedValue(null);

    await expect(service.findOne('usr_other', 'cnt_1')).rejects.toThrow(NotFoundException);
    await expect(service.update('usr_other', 'cnt_1', { name: 'Hack' })).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.remove('usr_other', 'cnt_1')).rejects.toThrow(NotFoundException);

    prisma.contact.findFirst.mockResolvedValue({ id: 'cnt_1' });
    const updated = await service.update('usr_1', 'cnt_1', { name: 'Taylor Updated' });
    expect(updated.name).toBe('Taylor Updated');

    const deleted = await service.remove('usr_1', 'cnt_1');
    expect(deleted).toEqual({ id: 'cnt_1', deleted: true });
  });
});
