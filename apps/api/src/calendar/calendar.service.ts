import { BadRequestException, Injectable, InternalServerErrorException } from '@nestjs/common';
import { createEvent, EventAttributes } from 'ics';

export interface CalendarTaskContext {
  id: string;
  title: string;
  description?: string | null;
  dueAt: Date | null;
  application?: {
    roleTitle: string;
    company?: {
      name: string;
    } | null;
  } | null;
}

@Injectable()
export class CalendarService {
  generateTaskIcs(task: CalendarTaskContext): string {
    if (!task.dueAt) {
      throw new BadRequestException('Cannot generate calendar event for a task without a due date.');
    }

    const due = new Date(task.dueAt);
    if (Number.isNaN(due.getTime())) {
      throw new BadRequestException('Invalid task due date.');
    }

    const startUtc: [number, number, number, number, number] = [
      due.getUTCFullYear(),
      due.getUTCMonth() + 1,
      due.getUTCDate(),
      due.getUTCHours(),
      due.getUTCMinutes(),
    ];

    const descriptionSections: string[] = [];
    if (task.description?.trim()) {
      descriptionSections.push(task.description.trim());
    }
    if (task.application) {
      const role = task.application.roleTitle;
      const company = task.application.company?.name;
      descriptionSections.push(
        company ? `Application: ${role} at ${company}` : `Application: ${role}`,
      );
    }

    const event: EventAttributes = {
      uid: `task-${task.id}@jobtracker.local`,
      productId: 'job-application-tracker-portal',
      title: task.title,
      description: descriptionSections.join('\n\n') || undefined,
      start: startUtc,
      startInputType: 'utc',
      startOutputType: 'utc',
      duration: { minutes: 30 },
      status: 'CONFIRMED',
    };

    const { error, value } = createEvent(event);
    if (error || !value) {
      throw new InternalServerErrorException(
        `Failed to generate ICS calendar event: ${error?.message ?? 'Unknown error'}`,
      );
    }

    return value;
  }
}
