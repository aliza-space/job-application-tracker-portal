import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { buildPaginationMeta } from '../common/utils/api-response';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { ListCompaniesQueryDto } from './dto/list-companies-query.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';

@Injectable()
export class CompaniesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateCompanyDto) {
    const existing = await this.prisma.company.findUnique({
      where: {
        userId_name: {
          userId,
          name: dto.name,
        },
      },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException(`Company "${dto.name}" already exists.`);
    }

    return this.prisma.company.create({
      data: {
        userId,
        name: dto.name,
        website: dto.website ?? null,
        industry: dto.industry ?? null,
        location: dto.location ?? null,
        notes: dto.notes ?? null,
      },
    });
  }

  async findAll(userId: string, query: ListCompaniesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.CompanyWhereInput = {
      userId,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { industry: { contains: query.search, mode: 'insensitive' } },
              { location: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.company.findMany({
        where,
        skip,
        take: limit,
        orderBy: { name: 'asc' },
        include: {
          _count: {
            select: {
              applications: true,
              contacts: true,
            },
          },
        },
      }),
      this.prisma.company.count({ where }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async findOne(userId: string, id: string) {
    const company = await this.prisma.company.findFirst({
      where: { id, userId },
      include: {
        _count: {
          select: {
            applications: true,
            contacts: true,
          },
        },
      },
    });

    if (!company) {
      throw new NotFoundException(`Company "${id}" was not found.`);
    }

    return company;
  }

  async update(userId: string, id: string, dto: UpdateCompanyDto) {
    await this.assertOwnership(userId, id);

    return this.prisma.company.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.website !== undefined ? { website: dto.website } : {}),
        ...(dto.industry !== undefined ? { industry: dto.industry } : {}),
        ...(dto.location !== undefined ? { location: dto.location } : {}),
        ...(dto.notes !== undefined ? { notes: dto.notes } : {}),
      },
    });
  }

  async remove(userId: string, id: string) {
    await this.assertOwnership(userId, id);

    // Applications and Contacts use onDelete: SetNull, preserving user records safely.
    await this.prisma.company.delete({
      where: { id },
    });

    return { id, deleted: true };
  }

  async assertOwnership(userId: string, companyId: string): Promise<void> {
    const company = await this.prisma.company.findFirst({
      where: { id: companyId, userId },
      select: { id: true },
    });

    if (!company) {
      throw new NotFoundException(`Company "${companyId}" was not found.`);
    }
  }
}
