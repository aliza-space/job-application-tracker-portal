export const APPLICATION_STAGES = [
  'SAVED',
  'APPLIED',
  'OA',
  'SCREEN',
  'TECH',
  'HM',
  'OFFER',
  'REJECT',
  'WITHDRAWN',
  'ACCEPTED',
] as const;

export type ApplicationStageType = (typeof APPLICATION_STAGES)[number];

export const APPLICATION_OUTCOMES = [
  'ACTIVE',
  'REJECTED',
  'WITHDRAWN',
  'NO_RESPONSE',
  'ACCEPTED',
] as const;

export type ApplicationOutcomeType = (typeof APPLICATION_OUTCOMES)[number];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const;

export type TaskPriorityType = (typeof TASK_PRIORITIES)[number];

export const ALLOWED_STAGE_TRANSITIONS: Record<
  ApplicationStageType,
  readonly ApplicationStageType[]
> = {
  SAVED: ['APPLIED', 'OA', 'SCREEN', 'TECH', 'HM', 'OFFER', 'REJECT', 'WITHDRAWN'],
  APPLIED: ['OA', 'SCREEN', 'TECH', 'HM', 'OFFER', 'REJECT', 'WITHDRAWN'],
  OA: ['SCREEN', 'TECH', 'HM', 'OFFER', 'REJECT', 'WITHDRAWN'],
  SCREEN: ['OA', 'TECH', 'HM', 'OFFER', 'REJECT', 'WITHDRAWN'],
  TECH: ['HM', 'OFFER', 'REJECT', 'WITHDRAWN'],
  HM: ['TECH', 'OFFER', 'REJECT', 'WITHDRAWN'],
  OFFER: ['ACCEPTED', 'REJECT', 'WITHDRAWN'],
  REJECT: [],
  WITHDRAWN: [],
  ACCEPTED: [],
};

export interface ApiResponse<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
