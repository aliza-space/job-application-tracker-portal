import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CalendarService } from '../calendar/calendar.service';
import { buildPaginationMeta } from '../common/utils/api-response';
import { PrismaService } from '../prisma/prisma.service';
import { RemindersQueueService } from '../queue/reminders-queue.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { ListTasksQueryDto } from './dto/list-tasks-query.dto';
import { UpdateTaskDto } from './dto/update-task.dto';

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly remindersQueueService: RemindersQueueService,
    private readonly calendarService: CalendarService,
  ) {}

  async create(userId: string, dto: CreateTaskDto) {
    if (dto.applicationId) {
      await this.assertApplicationOwnership(userId, dto.applicationId);
    }

    const task = await this.prisma.task.create({
      data: {
        userId,
        applicationId: dto.applicationId ?? null,
        title: dto.title,
        description: dto.description ?? null,
        dueAt: dto.dueAt ? new Date(dto.dueAt) : null,
        done: dto.done ?? false,
        priority: dto.priority,
      },
      include: {
        application: {
          include: {
            company: true,
          },
        },
      },
    });

    await this.remindersQueueService.syncTaskReminder(task);
    return task;
  }

  async findAll(userId: string, query: ListTasksQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const sortBy = query.sortBy ?? 'dueAt';
    const sortOrder = query.sortOrder ?? 'asc';

    const where: Prisma.TaskWhereInput = {
      userId,
      ...(query.done !== undefined ? { done: query.done } : {}),
      ...(query.applicationId ? { applicationId: query.applicationId } : {}),
      ...(query.priority ? { priority: query.priority } : {}),
    };

    const orderBy: Prisma.TaskOrderByWithRelationInput[] =
      sortBy === 'dueAt'
        ? [{ dueAt: { sort: sortOrder, nulls: 'last' } }, { createdAt: 'desc' }]
        : [{ createdAt: sortOrder }];

    const [items, total] = await this.prisma.$transaction([
      this.prisma.task.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: {
          application: {
            include: {
              company: true,
            },
          },
        },
      }),
      this.prisma.task.count({ where }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async findOne(userId: string, id: string) {
    const task = await this.prisma.task.findFirst({
      where: { id, userId },
      include: {
        application: {
          include: {
            company: true,
          },
        },
      },
    });

    if (!task) {
      throw new NotFoundException(`Task "${id}" was not found.`);
    }

    return task;
  }

  async update(userId: string, id: string, dto: UpdateTaskDto) {
    const existing = await this.assertOwnership(userId, id);

    if (dto.applicationId) {
      await this.assertApplicationOwnership(userId, dto.applicationId);
    }

    const nextDueAt =
      dto.dueAt !== undefined ? (dto.dueAt ? new Date(dto.dueAt) : null) : existing.dueAt;

    const dueDateChanged =
      dto.dueAt !== undefined &&
      (existing.dueAt?.getTime() ?? null) !== (nextDueAt?.getTime() ?? null);

    const updated = await this.prisma.task.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
        ...(dto.applicationId !== undefined ? { applicationId: dto.applicationId } : {}),
        ...(dto.dueAt !== undefined ? { dueAt: nextDueAt } : {}),
        ...(dto.done !== undefined ? { done: dto.done } : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dueDateChanged
          ? {
              reminderSentAt: null,
              reminderClaimedAt: null,
              reminderClaimToken: null,
              reminderSyncPending: false,
            }
          : {}),
      },
      include: {
        application: {
          include: {
            company: true,
          },
        },
      },
    });

    await this.remindersQueueService.syncTaskReminder(updated);
    return updated;
  }

  async remove(userId: string, id: string) {
    await this.assertOwnership(userId, id);

    await this.prisma.task.delete({
      where: { id },
    });

    await this.remindersQueueService.cancelReminder(id);
    return { id, deleted: true };
  }

  async exportCalendar(
    userId: string,
    id: string,
  ): Promise<{ filename: string; content: string }> {
    const task = await this.findOne(userId, id);
    const content = this.calendarService.generateTaskIcs(task);

    return {
      filename: `task-${task.id}.ics`,
      content,
    };
  }

  private async assertOwnership(userId: string, id: string) {
    const existing = await this.prisma.task.findFirst({
      where: { id, userId },
    });

    if (!existing) {
      throw new NotFoundException(`Task "${id}" was not found.`);
    }

    return existing;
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
