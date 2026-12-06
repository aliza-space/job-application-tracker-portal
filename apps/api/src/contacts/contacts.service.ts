import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { buildPaginationMeta } from '../common/utils/api-response';
import { CompaniesService } from '../companies/companies.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateContactDto } from './dto/create-contact.dto';
import { ListContactsQueryDto } from './dto/list-contacts-query.dto';
import { UpdateContactDto } from './dto/update-contact.dto';

@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companiesService: CompaniesService,
  ) {}

  async create(userId: string, dto: CreateContactDto) {
    if (dto.companyId) {
      await this.companiesService.assertOwnership(userId, dto.companyId);
    }

    return this.prisma.contact.create({
      data: {
        userId,
        companyId: dto.companyId ?? null,
        name: dto.name,
        email: dto.email ?? null,
        phone: dto.phone ?? null,
        roleTitle: dto.roleTitle ?? null,
        linkedinUrl: dto.linkedinUrl ?? null,
      },
      include: {
        company: true,
        _count: {
          select: {
            applications: true,
          },
        },
      },
    });
  }

  async findAll(userId: string, query: ListContactsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.ContactWhereInput = {
      userId,
      ...(query.companyId ? { companyId: query.companyId } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
              { roleTitle: { contains: query.search, mode: 'insensitive' } },
              {
                company: {
                  is: {
                    name: { contains: query.search, mode: 'insensitive' },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.contact.findMany({
        where,
        skip,
        take: limit,
        orderBy: { name: 'asc' },
        include: {
          company: true,
          _count: {
            select: {
              applications: true,
            },
          },
        },
      }),
      this.prisma.contact.count({ where }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async findOne(userId: string, id: string) {
    const contact = await this.prisma.contact.findFirst({
      where: { id, userId },
      include: {
        company: true,
        applications: {
          include: {
            application: {
              include: {
                company: true,
              },
            },
          },
        },
      },
    });

    if (!contact) {
      throw new NotFoundException(`Contact "${id}" was not found.`);
    }

    return contact;
  }

  async update(userId: string, id: string, dto: UpdateContactDto) {
    await this.assertOwnership(userId, id);

    if (dto.companyId) {
      await this.companiesService.assertOwnership(userId, dto.companyId);
    }

    return this.prisma.contact.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.companyId !== undefined ? { companyId: dto.companyId } : {}),
        ...(dto.email !== undefined ? { email: dto.email } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
        ...(dto.roleTitle !== undefined ? { roleTitle: dto.roleTitle } : {}),
        ...(dto.linkedinUrl !== undefined ? { linkedinUrl: dto.linkedinUrl } : {}),
      },
      include: {
        company: true,
        _count: {
          select: {
            applications: true,
          },
        },
      },
    });
  }

  async remove(userId: string, id: string) {
    await this.assertOwnership(userId, id);

    await this.prisma.contact.delete({
      where: { id },
    });

    return { id, deleted: true };
  }

  async assertOwnership(userId: string, contactId: string): Promise<void> {
    const contact = await this.prisma.contact.findFirst({
      where: { id: contactId, userId },
      select: { id: true },
    });

    if (!contact) {
      throw new NotFoundException(`Contact "${contactId}" was not found.`);
    }
  }
}
