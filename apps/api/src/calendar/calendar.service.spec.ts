import { BadRequestException } from '@nestjs/common';
import { CalendarService } from './calendar.service';

describe('CalendarService', () => {
  let service: CalendarService;

  beforeEach(() => {
    service = new CalendarService();
  });

  it('generates valid UTC ICS with 30-minute duration, UID, title, description, and application context', () => {
    const ics = service.generateTaskIcs({
      id: 'tsk_abc',
      title: 'System Design Interview',
      description: 'Review distributed queues',
      dueAt: new Date('2026-12-15T14:30:00.000Z'),
      application: {
        roleTitle: 'Staff Engineer',
        company: { name: 'Acme Corp' },
      },
    });

    const unfolded = ics.replace(/\r?\n[ \t]/g, '');

    expect(unfolded).toContain('BEGIN:VCALENDAR');
    expect(unfolded).toContain('UID:task-tsk_abc@jobtracker.local');
    expect(unfolded).toContain('SUMMARY:System Design Interview');
    expect(unfolded).toContain('DTSTART:20261215T143000Z');
    expect(unfolded).toContain('DURATION:PT30M');
    expect(unfolded).toContain('Staff Engineer at Acme Corp');
  });

  it('throws BadRequestException when task has no dueAt', () => {
    expect(() =>
      service.generateTaskIcs({
        id: 'tsk_nodate',
        title: 'General note',
        dueAt: null,
      }),
    ).toThrow(BadRequestException);
  });
});
