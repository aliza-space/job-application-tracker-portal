import {
  ApplicationOutcomeType,
  ApplicationStageType,
  PaginationMeta,
  TaskPriorityType,
} from '@tracker/shared';

export interface User {
  id: string;
  email: string;
  fullName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthResponseData {
  user: User;
  accessToken: string;
}

export interface Company {
  id: string;
  userId: string;
  name: string;
  website: string | null;
  industry: string | null;
  location: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  _count?: {
    applications: number;
    contacts: number;
  };
}

export interface StageHistoryEntry {
  id: string;
  applicationId: string;
  userId: string;
  fromStage: ApplicationStageType | null;
  toStage: ApplicationStageType;
  note: string | null;
  changedAt: string;
}

export interface Application {
  id: string;
  userId: string;
  companyId: string | null;
  roleTitle: string;
  jobUrl: string | null;
  location: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  description: string | null;
  stage: ApplicationStageType;
  outcome: ApplicationOutcomeType;
  appliedAt: string | null;
  createdAt: string;
  updatedAt: string;
  company?: Company | null;
  stageHistory?: StageHistoryEntry[];
  _count?: {
    stageHistory: number;
    tasks: number;
    documents: number;
    notes: number;
  };
}

export interface TaskItem {
  id: string;
  userId: string;
  applicationId: string | null;
  title: string;
  description: string | null;
  dueAt: string | null;
  done: boolean;
  priority: TaskPriorityType;
  reminderSentAt?: string | null;
  reminderSyncPending?: boolean;
  createdAt: string;
  updatedAt: string;
  application?: (Application & { company?: Company | null }) | null;
}

export interface Contact {
  id: string;
  userId: string;
  companyId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  roleTitle: string | null;
  linkedinUrl: string | null;
  createdAt: string;
  updatedAt: string;
  company?: Company | null;
  _count?: {
    applications: number;
  };
}

export interface ApplicationContact {
  applicationId: string;
  contactId: string;
  relationship: string | null;
  createdAt: string;
  contact: Contact;
}

export interface NoteItem {
  id: string;
  userId: string;
  applicationId: string | null;
  companyId: string | null;
  title: string | null;
  content: string;
  createdAt: string;
  updatedAt: string;
  application?: {
    id: string;
    roleTitle: string;
    company?: { id: string; name: string } | null;
  } | null;
  company?: { id: string; name: string } | null;
}

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface ApiErrorPayload {
  success: false;
  statusCode: number;
  error: string;
  message: string | string[];
  timestamp?: string;
  path?: string;
}
