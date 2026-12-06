import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { buildPaginationMeta } from '../common/utils/api-response';
import { CompaniesService } from '../companies/companies.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateNoteDto } from './dto/create-note.dto';
import { ListNotesQueryDto } from './dto/list-notes-query.dto';
import { UpdateNoteDto } from './dto/update-note.dto';

const NOTE_INCLUDE = {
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
  company: {
    select: {
      id: true,
      name: true,
    },
  },
} as const;

@Injectable()
export class NotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companiesService: CompaniesService,
  ) {}

  async create(userId: string, dto: CreateNoteDto) {
    if (dto.applicationId) {
      await this.assertApplicationOwnership(userId, dto.applicationId);
    }
    if (dto.companyId) {
      await this.companiesService.assertOwnership(userId, dto.companyId);
    }

    return this.prisma.note.create({
      data: {
        userId,
        applicationId: dto.applicationId ?? null,
        companyId: dto.companyId ?? null,
        title: dto.title ?? null,
        content: dto.content,
      },
      include: NOTE_INCLUDE,
    });
  }

  async findAll(userId: string, query: ListNotesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.NoteWhereInput = {
      userId,
      ...(query.applicationId ? { applicationId: query.applicationId } : {}),
      ...(query.companyId ? { companyId: query.companyId } : {}),
      ...(query.search
        ? {
            OR: [
              { title: { contains: query.search, mode: 'insensitive' } },
              { content: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.note.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: NOTE_INCLUDE,
      }),
      this.prisma.note.count({ where }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async findOne(userId: string, id: string) {
    const note = await this.prisma.note.findFirst({
      where: { id, userId },
      include: NOTE_INCLUDE,
    });

    if (!note) {
      throw new NotFoundException(`Note "${id}" was not found.`);
    }

    return note;
  }

  async update(userId: string, id: string, dto: UpdateNoteDto) {
    await this.assertOwnership(userId, id);

    if (dto.applicationId) {
      await this.assertApplicationOwnership(userId, dto.applicationId);
    }
    if (dto.companyId) {
      await this.companiesService.assertOwnership(userId, dto.companyId);
    }

    return this.prisma.note.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.content !== undefined ? { content: dto.content } : {}),
        ...(dto.applicationId !== undefined ? { applicationId: dto.applicationId } : {}),
        ...(dto.companyId !== undefined ? { companyId: dto.companyId } : {}),
      },
      include: NOTE_INCLUDE,
    });
  }

  async remove(userId: string, id: string) {
    await this.assertOwnership(userId, id);

    await this.prisma.note.delete({
      where: { id },
    });

    return { id, deleted: true };
  }

  private async assertOwnership(userId: string, id: string) {
    const note = await this.prisma.note.findFirst({
      where: { id, userId },
      select: { id: true },
    });

    if (!note) {
      throw new NotFoundException(`Note "${id}" was not found.`);
    }

    return note;
  }

  private async assertApplicationOwnership(userId: string, applicationId: string): Promise<void> {
    const application = await this.prisma.application.findFirst({
      where: { id: applicationId, userId },
      select: { id: true },
    });

    if (!application) {
      throw new NotFoundException(`Application "${applicationId}" was not found.`);
    }
  }
}
