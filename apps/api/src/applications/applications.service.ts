import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ApplicationOutcome, ApplicationStage, Prisma } from '@prisma/client';
import { ALLOWED_STAGE_TRANSITIONS, ApplicationStageType } from '@tracker/shared';
import { buildPaginationMeta } from '../common/utils/api-response';
import { CompaniesService } from '../companies/companies.service';
import { ContactsService } from '../contacts/contacts.service';
import { PrismaService } from '../prisma/prisma.service';
import { RemindersQueueService } from '../queue/reminders-queue.service';
import { CreateApplicationDto } from './dto/create-application.dto';
import { LinkApplicationContactDto } from './dto/link-application-contact.dto';
import { ListApplicationsQueryDto } from './dto/list-applications-query.dto';
import { UpdateApplicationStageDto } from './dto/update-application-stage.dto';
import { UpdateApplicationDto } from './dto/update-application.dto';

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly companiesService: CompaniesService,
    private readonly contactsService: ContactsService,
    private readonly remindersQueueService: RemindersQueueService,
  ) {}

  async create(userId: string, dto: CreateApplicationDto) {
    this.validateSalaryRange(dto.salaryMin, dto.salaryMax);

    if (dto.companyId) {
      await this.companiesService.assertOwnership(userId, dto.companyId);
    }

    const initialStage = dto.stage ?? ApplicationStage.SAVED;
    const initialOutcome = dto.outcome ?? this.deriveDefaultOutcome(initialStage, ApplicationOutcome.ACTIVE);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.application.create({
        data: {
          userId,
          companyId: dto.companyId ?? null,
          roleTitle: dto.roleTitle,
          jobUrl: dto.jobUrl ?? null,
          location: dto.location ?? null,
          salaryMin: dto.salaryMin ?? null,
          salaryMax: dto.salaryMax ?? null,
          currency: dto.currency ?? null,
          description: dto.description ?? null,
          stage: initialStage,
          outcome: initialOutcome,
          appliedAt: dto.appliedAt
            ? new Date(dto.appliedAt)
            : initialStage === ApplicationStage.APPLIED
              ? new Date()
              : null,
        },
        include: {
          company: true,
        },
      });

      await tx.stageHistory.create({
        data: {
          applicationId: created.id,
          userId,
          fromStage: null,
          toStage: initialStage,
          note: 'Application created',
        },
      });

      return tx.application.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          company: true,
          stageHistory: {
            orderBy: { changedAt: 'desc' },
          },
        },
      });
    });
  }

  async findAll(userId: string, query: ListApplicationsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.ApplicationWhereInput = {
      userId,
      ...(query.stage ? { stage: query.stage } : {}),
      ...(query.outcome ? { outcome: query.outcome } : {}),
      ...(query.companyId ? { companyId: query.companyId } : {}),
      ...(query.search
        ? {
            OR: [
              { roleTitle: { contains: query.search, mode: 'insensitive' } },
              { location: { contains: query.search, mode: 'insensitive' } },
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
      this.prisma.application.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          company: true,
          _count: {
            select: {
              stageHistory: true,
              tasks: true,
              documents: true,
              notes: true,
            },
          },
        },
      }),
      this.prisma.application.count({ where }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async findOne(userId: string, id: string) {
    const application = await this.prisma.application.findFirst({
      where: { id, userId },
      include: {
        company: true,
        stageHistory: {
          orderBy: { changedAt: 'desc' },
        },
      },
    });

    if (!application) {
      throw new NotFoundException(`Application "${id}" was not found.`);
    }

    return application;
  }

  async update(userId: string, id: string, dto: UpdateApplicationDto) {
    const existing = await this.assertOwnership(userId, id);

    const effectiveMin = dto.salaryMin !== undefined ? dto.salaryMin : existing.salaryMin;
    const effectiveMax = dto.salaryMax !== undefined ? dto.salaryMax : existing.salaryMax;
    this.validateSalaryRange(effectiveMin, effectiveMax);

    if (dto.companyId) {
      await this.companiesService.assertOwnership(userId, dto.companyId);
    }

    return this.prisma.application.update({
      where: { id },
      data: {
        ...(dto.roleTitle !== undefined ? { roleTitle: dto.roleTitle } : {}),
        ...(dto.companyId !== undefined ? { companyId: dto.companyId } : {}),
        ...(dto.jobUrl !== undefined ? { jobUrl: dto.jobUrl } : {}),
        ...(dto.location !== undefined ? { location: dto.location } : {}),
        ...(dto.salaryMin !== undefined ? { salaryMin: dto.salaryMin } : {}),
        ...(dto.salaryMax !== undefined ? { salaryMax: dto.salaryMax } : {}),
        ...(dto.currency !== undefined ? { currency: dto.currency } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.outcome !== undefined ? { outcome: dto.outcome } : {}),
        ...(dto.appliedAt !== undefined
          ? { appliedAt: dto.appliedAt ? new Date(dto.appliedAt) : null }
          : {}),
      },
      include: {
        company: true,
        stageHistory: {
          orderBy: { changedAt: 'desc' },
        },
      },
    });
  }

  async updateStage(userId: string, id: string, dto: UpdateApplicationStageDto) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.application.findFirst({
        where: { id, userId },
      });

      if (!existing) {
        throw new NotFoundException(`Application "${id}" was not found.`);
      }

      if (existing.stage === dto.stage) {
        throw new BadRequestException(`Application is already in stage "${dto.stage}".`);
      }

      const allowedNext =
        ALLOWED_STAGE_TRANSITIONS[existing.stage as ApplicationStageType] ?? [];

      if (!allowedNext.includes(dto.stage as ApplicationStageType)) {
        throw new BadRequestException(
          `Invalid stage transition from "${existing.stage}" to "${dto.stage}". Allowed transitions: ${
            allowedNext.length > 0 ? allowedNext.join(', ') : 'none (terminal stage)'
          }.`,
        );
      }

      const nextOutcome =
        dto.outcome ?? this.deriveDefaultOutcome(dto.stage, existing.outcome);

      const updated = await tx.application.update({
        where: { id },
        data: {
          stage: dto.stage,
          outcome: nextOutcome,
          appliedAt:
            dto.stage === ApplicationStage.APPLIED && !existing.appliedAt
              ? new Date()
              : existing.appliedAt,
        },
      });

      await tx.stageHistory.create({
        data: {
          applicationId: updated.id,
          userId,
          fromStage: existing.stage,
          toStage: dto.stage,
          note: dto.note ?? null,
        },
      });

      return tx.application.findUniqueOrThrow({
        where: { id: updated.id },
        include: {
          company: true,
          stageHistory: {
            orderBy: { changedAt: 'desc' },
          },
        },
      });
    });
  }

  async remove(userId: string, id: string) {
    await this.assertOwnership(userId, id);

    const linkedTasks = await this.prisma.task.findMany({
      where: { applicationId: id, userId },
      select: { id: true },
    });

    await this.prisma.application.delete({
      where: { id },
    });

    await this.remindersQueueService.cancelRemindersForTasks(
      linkedTasks.map((task) => task.id),
    );

    return { id, deleted: true };
  }

  async listContacts(userId: string, applicationId: string) {
    await this.assertOwnership(userId, applicationId);

    return this.prisma.applicationContact.findMany({
      where: {
        applicationId,
        application: { userId },
        contact: { userId },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        contact: {
          include: {
            company: true,
          },
        },
      },
    });
  }

  async linkContact(
    userId: string,
    applicationId: string,
    dto: LinkApplicationContactDto,
  ) {
    await this.assertOwnership(userId, applicationId);
    await this.contactsService.assertOwnership(userId, dto.contactId);

    const existing = await this.prisma.applicationContact.findUnique({
      where: {
        applicationId_contactId: {
          applicationId,
          contactId: dto.contactId,
        },
      },
    });

    if (existing) {
      throw new ConflictException('Contact is already associated with this application.');
    }

    return this.prisma.applicationContact.create({
      data: {
        applicationId,
        contactId: dto.contactId,
        relationship: dto.relationship ?? null,
      },
      include: {
        contact: {
          include: {
            company: true,
          },
        },
      },
    });
  }

  async unlinkContact(userId: string, applicationId: string, contactId: string) {
    await this.assertOwnership(userId, applicationId);
    await this.contactsService.assertOwnership(userId, contactId);

    const existing = await this.prisma.applicationContact.findUnique({
      where: {
        applicationId_contactId: {
          applicationId,
          contactId,
        },
      },
    });

    if (!existing) {
      throw new NotFoundException(
        `Association between application "${applicationId}" and contact "${contactId}" was not found.`,
      );
    }

    await this.prisma.applicationContact.delete({
      where: {
        applicationId_contactId: {
          applicationId,
          contactId,
        },
      },
    });

    return { applicationId, contactId, deleted: true };
  }

  private async assertOwnership(userId: string, id: string) {
    const existing = await this.prisma.application.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      throw new NotFoundException(`Application "${id}" was not found.`);
    }

    return existing;
  }

  private validateSalaryRange(min?: number | null, max?: number | null): void {
    if (min !== null && min !== undefined && max !== null && max !== undefined && min > max) {
      throw new BadRequestException('salaryMin cannot exceed salaryMax.');
    }
  }

  private deriveDefaultOutcome(
    stage: ApplicationStage,
    fallback: ApplicationOutcome,
  ): ApplicationOutcome {
    if (stage === ApplicationStage.REJECT) {
      return ApplicationOutcome.REJECTED;
    }
    if (stage === ApplicationStage.WITHDRAWN) {
      return ApplicationOutcome.WITHDRAWN;
    }
    if (stage === ApplicationStage.ACCEPTED) {
      return ApplicationOutcome.ACCEPTED;
    }
    return fallback;
  }
}
