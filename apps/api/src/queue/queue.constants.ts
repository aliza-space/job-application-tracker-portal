export const REMINDERS_QUEUE = 'reminders';
export const REMINDER_JOB_NAME = 'task-due-reminder';
export const REMINDER_LEAD_TIME_MS = 30 * 60 * 1000;
export const DEFAULT_REMINDER_CLAIM_LEASE_MS = 5 * 60 * 1000;

export function getReminderJobId(taskId: string): string {
  return `reminder-task-${taskId}`;
}
