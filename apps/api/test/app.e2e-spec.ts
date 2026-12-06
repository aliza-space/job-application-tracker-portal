import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ApplicationOutcome, ApplicationStage, TaskPriority } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { PrismaService } from '../src/prisma/prisma.service';
import { getReminderJobId, REMINDERS_QUEUE } from '../src/queue/queue.constants';

interface UserRow {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface CompanyRow {
  id: string;
  userId: string;
  name: string;
  website: string | null;
  industry: string | null;
  location: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface ApplicationRow {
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
  stage: ApplicationStage;
  outcome: ApplicationOutcome;
  appliedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface StageHistoryRow {
  id: string;
  applicationId: string;
  userId: string;
  fromStage: ApplicationStage | null;
  toStage: ApplicationStage;
  note: string | null;
  changedAt: Date;
}

interface TaskRow {
  id: string;
  userId: string;
  applicationId: string | null;
  title: string;
  description: string | null;
  dueAt: Date | null;
  done: boolean;
  priority: TaskPriority;
  reminderSentAt: Date | null;
  reminderClaimedAt: Date | null;
  reminderClaimToken: string | null;
  reminderSyncPending: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface ContactRow {
  id: string;
  userId: string;
  companyId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  roleTitle: string | null;
  linkedinUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface ApplicationContactRow {
  applicationId: string;
  contactId: string;
  relationship: string | null;
  createdAt: Date;
}

interface NoteRow {
  id: string;
  userId: string;
  applicationId: string | null;
  companyId: string | null;
  title: string | null;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}

function createInMemoryQueueMock() {
  const jobs = new Map<
    string,
    {
      id: string;
      name: string;
      data: Record<string, unknown>;
      opts: Record<string, unknown>;
      getState: () => Promise<string>;
      remove: () => Promise<void>;
    }
  >();

  return {
    jobs,
    getJob: jest.fn(async (jobId: string) => jobs.get(jobId) ?? null),
    add: jest.fn(
      async (
        name: string,
        data: Record<string, unknown>,
        opts: Record<string, unknown>,
      ) => {
        const id = String(opts.jobId ?? `${name}_${Date.now()}`);
        const entry = {
          id,
          name,
          data,
          opts,
          getState: async () => 'delayed',
          remove: async () => {
            jobs.delete(id);
          },
        };
        jobs.set(id, entry);
        return entry;
      },
    ),
    close: jest.fn().mockResolvedValue(undefined),
  };
}

function createInMemoryPrismaMock() {
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;
  const users: UserRow[] = [];
  const companies: CompanyRow[] = [];
  const applications: ApplicationRow[] = [];
  const stageHistory: StageHistoryRow[] = [];
  const tasks: TaskRow[] = [];
  const contacts: ContactRow[] = [];
  const applicationContacts: ApplicationContactRow[] = [];
  const notes: NoteRow[] = [];

  const selectFields = <T extends Record<string, unknown>>(
    row: T,
    select?: Record<string, boolean>,
  ): Partial<T> | T => {
    if (!select) return { ...row };
    const out: Record<string, unknown> = {};
    for (const [key, enabled] of Object.entries(select)) {
      if (enabled) out[key] = row[key];
    }
    return out as Partial<T>;
  };

  const hydrateApplication = (
    app: ApplicationRow,
    include?: Record<string, unknown>,
  ) => {
    const out: Record<string, unknown> = { ...app };
    if (include?.company) {
      out.company = companies.find((c) => c.id === app.companyId) ?? null;
    }
    if (include?.stageHistory) {
      out.stageHistory = stageHistory
        .filter((h) => h.applicationId === app.id)
        .sort((a, b) => b.changedAt.getTime() - a.changedAt.getTime());
    }
    if (include?._count) {
      out._count = {
        stageHistory: stageHistory.filter((h) => h.applicationId === app.id).length,
        tasks: tasks.filter((t) => t.applicationId === app.id).length,
        documents: 0,
        notes: 0,
      };
    }
    return out;
  };

  const hydrateTask = (task: TaskRow, include?: Record<string, unknown>) => {
    const out: Record<string, unknown> = { ...task };
    if (include?.application) {
      const app = applications.find((a) => a.id === task.applicationId) ?? null;
      if (app) {
        const appInclude =
          typeof include.application === 'object' && include.application !== null
            ? ((include.application as Record<string, unknown>).include as Record<string, unknown>)
            : undefined;
        out.application = hydrateApplication(app, appInclude);
      } else {
        out.application = null;
      }
    }
    return out;
  };

  const client: Record<string, unknown> = {
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    $transaction: jest.fn(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return arg(client);
      }
      if (Array.isArray(arg)) {
        return Promise.all(arg);
      }
      return arg;
    }),
    user: {
      findUnique: jest.fn(
        async ({
          where,
          select,
        }: {
          where: { id?: string; email?: string };
          select?: Record<string, boolean>;
        }) => {
          const found = users.find((u) =>
            where.id ? u.id === where.id : u.email === where.email,
          );
          return found
            ? selectFields(found as unknown as Record<string, unknown>, select)
            : null;
        },
      ),
      create: jest.fn(
        async ({
          data,
          select,
        }: {
          data: { email: string; passwordHash: string; fullName?: string | null };
          select?: Record<string, boolean>;
        }) => {
          const now = new Date();
          const row: UserRow = {
            id: nextId('usr'),
            email: data.email,
            passwordHash: data.passwordHash,
            fullName: data.fullName ?? null,
            createdAt: now,
            updatedAt: now,
          };
          users.push(row);
          return selectFields(row as unknown as Record<string, unknown>, select);
        },
      ),
    },
    company: {
      findUnique: jest.fn(
        async ({ where }: { where: { userId_name?: { userId: string; name: string } } }) => {
          if (where.userId_name) {
            return (
              companies.find(
                (c) =>
                  c.userId === where.userId_name?.userId &&
                  c.name === where.userId_name?.name,
              ) ?? null
            );
          }
          return null;
        },
      ),
      findFirst: jest.fn(
        async ({ where }: { where: { id?: string; userId?: string } }) =>
          companies.find(
            (c) =>
              (where.id ? c.id === where.id : true) &&
              (where.userId ? c.userId === where.userId : true),
          ) ?? null,
      ),
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        companies
          .filter((c) => c.userId === where.userId)
          .map((c) => ({
            ...c,
            _count: {
              applications: applications.filter((a) => a.companyId === c.id).length,
              contacts: 0,
            },
          })),
      ),
      count: jest.fn(
        async ({ where }: { where: { userId: string } }) =>
          companies.filter((c) => c.userId === where.userId).length,
      ),
      create: jest.fn(
        async ({ data }: { data: Omit<CompanyRow, 'id' | 'createdAt' | 'updatedAt'> }) => {
          const now = new Date();
          const row: CompanyRow = {
            id: nextId('cmp'),
            ...data,
            createdAt: now,
            updatedAt: now,
          };
          companies.push(row);
          return { ...row };
        },
      ),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<CompanyRow> }) => {
          const idx = companies.findIndex((c) => c.id === where.id);
          companies[idx] = { ...companies[idx], ...data, updatedAt: new Date() };
          return { ...companies[idx] };
        },
      ),
      delete: jest.fn(async ({ where }: { where: { id: string } }) => {
        const idx = companies.findIndex((c) => c.id === where.id);
        const [removed] = companies.splice(idx, 1);
        for (const app of applications) {
          if (app.companyId === where.id) app.companyId = null;
        }
        return removed;
      }),
    },
    application: {
      create: jest.fn(
        async ({
          data,
          include,
        }: {
          data: Partial<ApplicationRow>;
          include?: Record<string, unknown>;
        }) => {
          const now = new Date();
          const row: ApplicationRow = {
            id: nextId('app'),
            userId: data.userId!,
            companyId: data.companyId ?? null,
            roleTitle: data.roleTitle!,
            jobUrl: data.jobUrl ?? null,
            location: data.location ?? null,
            salaryMin: data.salaryMin ?? null,
            salaryMax: data.salaryMax ?? null,
            currency: data.currency ?? null,
            description: data.description ?? null,
            stage: data.stage ?? ApplicationStage.SAVED,
            outcome: data.outcome ?? ApplicationOutcome.ACTIVE,
            appliedAt: data.appliedAt ?? null,
            createdAt: now,
            updatedAt: now,
          };
          applications.push(row);
          return hydrateApplication(row, include);
        },
      ),
      findUniqueOrThrow: jest.fn(
        async ({
          where,
          include,
        }: {
          where: { id: string };
          include?: Record<string, unknown>;
        }) => {
          const row = applications.find((a) => a.id === where.id);
          if (!row) throw new Error('Not found');
          return hydrateApplication(row, include);
        },
      ),
      findFirst: jest.fn(
        async ({
          where,
          include,
        }: {
          where: { id?: string; userId?: string };
          include?: Record<string, unknown>;
        }) => {
          const row = applications.find(
            (a) =>
              (where.id ? a.id === where.id : true) &&
              (where.userId ? a.userId === where.userId : true),
          );
          return row ? hydrateApplication(row, include) : null;
        },
      ),
      findMany: jest.fn(
        async ({
          where,
          include,
        }: {
          where: {
            userId: string;
            stage?: ApplicationStage;
            outcome?: ApplicationOutcome;
            companyId?: string;
          };
          include?: Record<string, unknown>;
        }) =>
          applications
            .filter(
              (a) =>
                a.userId === where.userId &&
                (where.stage ? a.stage === where.stage : true) &&
                (where.outcome ? a.outcome === where.outcome : true) &&
                (where.companyId ? a.companyId === where.companyId : true),
            )
            .map((a) => hydrateApplication(a, include)),
      ),
      count: jest.fn(
        async ({ where }: { where: { userId: string; stage?: ApplicationStage } }) =>
          applications.filter(
            (a) =>
              a.userId === where.userId &&
              (where.stage ? a.stage === where.stage : true),
          ).length,
      ),
      update: jest.fn(
        async ({
          where,
          data,
          include,
        }: {
          where: { id: string };
          data: Partial<ApplicationRow>;
          include?: Record<string, unknown>;
        }) => {
          const idx = applications.findIndex((a) => a.id === where.id);
          applications[idx] = { ...applications[idx], ...data, updatedAt: new Date() };
          return hydrateApplication(applications[idx], include);
        },
      ),
      delete: jest.fn(async ({ where }: { where: { id: string } }) => {
        const idx = applications.findIndex((a) => a.id === where.id);
        const [removed] = applications.splice(idx, 1);
        for (let i = tasks.length - 1; i >= 0; i -= 1) {
          if (tasks[i].applicationId === where.id) {
            tasks.splice(i, 1);
          }
        }
        return removed;
      }),
    },
    stageHistory: {
      create: jest.fn(
        async ({ data }: { data: Omit<StageHistoryRow, 'id' | 'changedAt'> }) => {
          const row: StageHistoryRow = {
            id: nextId('sh'),
            ...data,
            changedAt: new Date(),
          };
          stageHistory.push(row);
          return { ...row };
        },
      ),
    },
    task: {
      create: jest.fn(
        async ({
          data,
          include,
        }: {
          data: Partial<TaskRow>;
          include?: Record<string, unknown>;
        }) => {
          const now = new Date();
          const row: TaskRow = {
            id: nextId('tsk'),
            userId: data.userId!,
            applicationId: data.applicationId ?? null,
            title: data.title!,
            description: data.description ?? null,
            dueAt: data.dueAt ?? null,
            done: data.done ?? false,
            priority: data.priority ?? TaskPriority.MEDIUM,
            reminderSentAt: null,
            reminderClaimedAt: null,
            reminderClaimToken: null,
            reminderSyncPending: false,
            createdAt: now,
            updatedAt: now,
          };
          tasks.push(row);
          return hydrateTask(row, include);
        },
      ),
      findFirst: jest.fn(
        async ({
          where,
          include,
        }: {
          where: { id?: string; userId?: string };
          include?: Record<string, unknown>;
        }) => {
          const row = tasks.find(
            (t) =>
              (where.id ? t.id === where.id : true) &&
              (where.userId ? t.userId === where.userId : true),
          );
          return row ? hydrateTask(row, include) : null;
        },
      ),
      findMany: jest.fn(
        async ({
          where,
          include,
          select,
          skip = 0,
          take = 20,
        }: {
          where: {
            userId?: string;
            done?: boolean;
            applicationId?: string;
            priority?: TaskPriority;
          };
          include?: Record<string, unknown>;
          select?: Record<string, boolean>;
          skip?: number;
          take?: number;
        }) => {
          const filtered = tasks
            .filter(
              (t) =>
                (where.userId !== undefined ? t.userId === where.userId : true) &&
                (where.done !== undefined ? t.done === where.done : true) &&
                (where.applicationId !== undefined
                  ? t.applicationId === where.applicationId
                  : true) &&
                (where.priority !== undefined ? t.priority === where.priority : true),
            )
            .sort((a, b) => {
              const aDue = a.dueAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
              const bDue = b.dueAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
              return aDue - bDue;
            });

          const paged = filtered.slice(skip, skip + take);
          if (select) {
            return paged.map((t) =>
              selectFields(t as unknown as Record<string, unknown>, select),
            );
          }
          return paged.map((t) => hydrateTask(t, include));
        },
      ),
      count: jest.fn(
        async ({
          where,
        }: {
          where: {
            userId?: string;
            done?: boolean;
            applicationId?: string;
            priority?: TaskPriority;
          };
        }) =>
          tasks.filter(
            (t) =>
              (where.userId !== undefined ? t.userId === where.userId : true) &&
              (where.done !== undefined ? t.done === where.done : true) &&
              (where.applicationId !== undefined
                ? t.applicationId === where.applicationId
                : true) &&
              (where.priority !== undefined ? t.priority === where.priority : true),
          ).length,
      ),
      update: jest.fn(
        async ({
          where,
          data,
          include,
        }: {
          where: { id: string };
          data: Partial<TaskRow>;
          include?: Record<string, unknown>;
        }) => {
          const idx = tasks.findIndex((t) => t.id === where.id);
          tasks[idx] = { ...tasks[idx], ...data, updatedAt: new Date() };
          return hydrateTask(tasks[idx], include);
        },
      ),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id?: string };
          data: Partial<TaskRow>;
        }) => {
          let count = 0;
          for (let i = 0; i < tasks.length; i += 1) {
            if (!where.id || tasks[i].id === where.id) {
              tasks[i] = { ...tasks[i], ...data, updatedAt: new Date() };
              count += 1;
            }
          }
          return { count };
        },
      ),
      delete: jest.fn(async ({ where }: { where: { id: string } }) => {
        const idx = tasks.findIndex((t) => t.id === where.id);
        const [removed] = tasks.splice(idx, 1);
        return removed;
      }),
    },
    contact: {
      create: jest.fn(
        async ({
          data,
          include,
        }: {
          data: Partial<ContactRow>;
          include?: Record<string, unknown>;
        }) => {
          const now = new Date();
          const row: ContactRow = {
            id: nextId('cnt'),
            userId: data.userId!,
            companyId: data.companyId ?? null,
            name: data.name!,
            email: data.email ?? null,
            phone: data.phone ?? null,
            roleTitle: data.roleTitle ?? null,
            linkedinUrl: data.linkedinUrl ?? null,
            createdAt: now,
            updatedAt: now,
          };
          contacts.push(row);
          return {
            ...row,
            ...(include?.company
              ? { company: companies.find((c) => c.id === row.companyId) ?? null }
              : {}),
            ...(include?._count
              ? {
                  _count: {
                    applications: applicationContacts.filter((ac) => ac.contactId === row.id)
                      .length,
                  },
                }
              : {}),
          };
        },
      ),
      findFirst: jest.fn(
        async ({
          where,
          include,
        }: {
          where: { id?: string; userId?: string };
          include?: Record<string, unknown>;
        }) => {
          const row = contacts.find(
            (c) =>
              (where.id ? c.id === where.id : true) &&
              (where.userId ? c.userId === where.userId : true),
          );
          if (!row) return null;
          return {
            ...row,
            ...(include?.company
              ? { company: companies.find((c) => c.id === row.companyId) ?? null }
              : {}),
            ...(include?.applications
              ? {
                  applications: applicationContacts
                    .filter((ac) => ac.contactId === row.id)
                    .map((ac) => ({
                      ...ac,
                      application: hydrateApplication(
                        applications.find((a) => a.id === ac.applicationId)!,
                        { company: true },
                      ),
                    })),
                }
              : {}),
          };
        },
      ),
      findMany: jest.fn(
        async ({
          where,
          skip = 0,
          take = 20,
        }: {
          where: { userId: string; companyId?: string; OR?: Array<Record<string, unknown>> };
          skip?: number;
          take?: number;
        }) =>
          contacts
            .filter((c) => {
              if (c.userId !== where.userId) return false;
              if (where.companyId && c.companyId !== where.companyId) return false;
              if (where.OR) {
                const term = String(
                  ((where.OR[0] as Record<string, Record<string, unknown>>).name?.contains ??
                    ''),
                ).toLowerCase();
                const comp = companies.find((co) => co.id === c.companyId);
                return (
                  c.name.toLowerCase().includes(term) ||
                  (c.email ?? '').toLowerCase().includes(term) ||
                  (c.roleTitle ?? '').toLowerCase().includes(term) ||
                  (comp?.name ?? '').toLowerCase().includes(term)
                );
              }
              return true;
            })
            .slice(skip, skip + take)
            .map((c) => ({
              ...c,
              company: companies.find((co) => co.id === c.companyId) ?? null,
              _count: {
                applications: applicationContacts.filter((ac) => ac.contactId === c.id)
                  .length,
              },
            })),
      ),
      count: jest.fn(
        async ({ where }: { where: { userId: string; companyId?: string } }) =>
          contacts.filter(
            (c) =>
              c.userId === where.userId &&
              (where.companyId ? c.companyId === where.companyId : true),
          ).length,
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: Partial<ContactRow>;
        }) => {
          const idx = contacts.findIndex((c) => c.id === where.id);
          contacts[idx] = { ...contacts[idx], ...data, updatedAt: new Date() };
          const row = contacts[idx];
          return {
            ...row,
            company: companies.find((c) => c.id === row.companyId) ?? null,
            _count: {
              applications: applicationContacts.filter((ac) => ac.contactId === row.id)
                .length,
            },
          };
        },
      ),
      delete: jest.fn(async ({ where }: { where: { id: string } }) => {
        const idx = contacts.findIndex((c) => c.id === where.id);
        const [removed] = contacts.splice(idx, 1);
        for (let i = applicationContacts.length - 1; i >= 0; i -= 1) {
          if (applicationContacts[i].contactId === where.id) {
            applicationContacts.splice(i, 1);
          }
        }
        return removed;
      }),
    },
    applicationContact: {
      findMany: jest.fn(async ({ where }: { where: { applicationId: string } }) =>
        applicationContacts
          .filter((ac) => ac.applicationId === where.applicationId)
          .map((ac) => {
            const c = contacts.find((cnt) => cnt.id === ac.contactId)!;
            return {
              ...ac,
              contact: {
                ...c,
                company: companies.find((co) => co.id === c.companyId) ?? null,
              },
            };
          }),
      ),
      findUnique: jest.fn(
        async ({
          where,
        }: {
          where: { applicationId_contactId: { applicationId: string; contactId: string } };
        }) =>
          applicationContacts.find(
            (ac) =>
              ac.applicationId === where.applicationId_contactId.applicationId &&
              ac.contactId === where.applicationId_contactId.contactId,
          ) ?? null,
      ),
      create: jest.fn(async ({ data }: { data: Partial<ApplicationContactRow> }) => {
        const row: ApplicationContactRow = {
          applicationId: data.applicationId!,
          contactId: data.contactId!,
          relationship: data.relationship ?? null,
          createdAt: new Date(),
        };
        applicationContacts.push(row);
        const c = contacts.find((cnt) => cnt.id === row.contactId)!;
        return {
          ...row,
          contact: {
            ...c,
            company: companies.find((co) => co.id === c.companyId) ?? null,
          },
        };
      }),
      delete: jest.fn(
        async ({
          where,
        }: {
          where: { applicationId_contactId: { applicationId: string; contactId: string } };
        }) => {
          const idx = applicationContacts.findIndex(
            (ac) =>
              ac.applicationId === where.applicationId_contactId.applicationId &&
              ac.contactId === where.applicationId_contactId.contactId,
          );
          const [removed] = applicationContacts.splice(idx, 1);
          return removed;
        },
      ),
    },
    note: {
      create: jest.fn(async ({ data }: { data: Partial<NoteRow> }) => {
        const now = new Date();
        const row: NoteRow = {
          id: nextId('nte'),
          userId: data.userId!,
          applicationId: data.applicationId ?? null,
          companyId: data.companyId ?? null,
          title: data.title ?? null,
          content: data.content!,
          createdAt: now,
          updatedAt: now,
        };
        notes.push(row);
        const app = applications.find((a) => a.id === row.applicationId) ?? null;
        const comp = companies.find((c) => c.id === row.companyId) ?? null;
        return {
          ...row,
          application: app ? { id: app.id, roleTitle: app.roleTitle, company: comp } : null,
          company: comp ? { id: comp.id, name: comp.name } : null,
        };
      }),
      findFirst: jest.fn(
        async ({ where }: { where: { id?: string; userId?: string } }) => {
          const row = notes.find(
            (n) =>
              (where.id ? n.id === where.id : true) &&
              (where.userId ? n.userId === where.userId : true),
          );
          if (!row) return null;
          const app = applications.find((a) => a.id === row.applicationId) ?? null;
          const comp = companies.find((c) => c.id === row.companyId) ?? null;
          return {
            ...row,
            application: app ? { id: app.id, roleTitle: app.roleTitle, company: comp } : null,
            company: comp ? { id: comp.id, name: comp.name } : null,
          };
        },
      ),
      findMany: jest.fn(
        async ({
          where,
          skip = 0,
          take = 20,
        }: {
          where: { userId: string; applicationId?: string; companyId?: string };
          skip?: number;
          take?: number;
        }) =>
          notes
            .filter(
              (n) =>
                n.userId === where.userId &&
                (where.applicationId ? n.applicationId === where.applicationId : true) &&
                (where.companyId ? n.companyId === where.companyId : true),
            )
            .slice(skip, skip + take)
            .map((row) => {
              const app = applications.find((a) => a.id === row.applicationId) ?? null;
              const comp = companies.find((c) => c.id === row.companyId) ?? null;
              return {
                ...row,
                application: app ? { id: app.id, roleTitle: app.roleTitle, company: comp } : null,
                company: comp ? { id: comp.id, name: comp.name } : null,
              };
            }),
      ),
      count: jest.fn(
        async ({
          where,
        }: {
          where: { userId: string; applicationId?: string; companyId?: string };
        }) =>
          notes.filter(
            (n) =>
              n.userId === where.userId &&
              (where.applicationId ? n.applicationId === where.applicationId : true) &&
              (where.companyId ? n.companyId === where.companyId : true),
          ).length,
      ),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<NoteRow> }) => {
          const idx = notes.findIndex((n) => n.id === where.id);
          notes[idx] = { ...notes[idx], ...data, updatedAt: new Date() };
          const row = notes[idx];
          const app = applications.find((a) => a.id === row.applicationId) ?? null;
          const comp = companies.find((c) => c.id === row.companyId) ?? null;
          return {
            ...row,
            application: app ? { id: app.id, roleTitle: app.roleTitle, company: comp } : null,
            company: comp ? { id: comp.id, name: comp.name } : null,
          };
        },
      ),
      delete: jest.fn(async ({ where }: { where: { id: string } }) => {
        const idx = notes.findIndex((n) => n.id === where.id);
        const [removed] = notes.splice(idx, 1);
        return removed;
      }),
    },
  };

  return client;
}

describe('Steps 1–4 API Acceptance Suite (HTTP + Validation + Auth + Tasks + BullMQ + ICS)', () => {
  let app: INestApplication;
  let mockQueue: ReturnType<typeof createInMemoryQueueMock>;
  let userAToken = '';
  let userBToken = '';
  let companyId = '';
  let applicationId = '';
  let linkedTaskId = '';
  let generalTaskId = '';

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test_only_jwt_secret_minimum_32_characters_long';
    process.env.JWT_EXPIRES_IN = '15m';

    const mockPrisma = createInMemoryPrismaMock();
    mockQueue = createInMemoryQueueMock();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .overrideProvider(getQueueToken(REMINDERS_QUEUE))
      .useValue(mockQueue)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /api/v1/health returns service ok', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
  });

  it('POST /api/v1/auth/register creates user A, hashes password, and omits passwordHash', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'Alice@Example.com',
        password: 'StrongPassword123!',
        fullName: 'Alice Candidate',
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('alice@example.com');
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(typeof res.body.data.accessToken).toBe('string');
  });

  it('POST /api/v1/auth/register rejects duplicate email with 409', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'alice@example.com',
        password: 'StrongPassword123!',
      })
      .expect(409);
  });

  it('POST /api/v1/auth/login authenticates user A and rejects bad password', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'alice@example.com', password: 'WrongPassword!' })
      .expect(401);

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'alice@example.com', password: 'StrongPassword123!' })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.user.passwordHash).toBeUndefined();
    userAToken = res.body.data.accessToken;
  });

  it('GET /api/v1/auth/me requires JWT and returns authenticated user profile', async () => {
    await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);

    const res = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);

    expect(res.body.data.email).toBe('alice@example.com');
    expect(res.body.data.passwordHash).toBeUndefined();
  });

  it('POST /api/v1/companies creates a company for user A', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        name: 'Acme Corp',
        website: 'https://acme.example.com',
        industry: 'Software',
        location: 'Remote',
      })
      .expect(201);

    expect(res.body.data.name).toBe('Acme Corp');
    companyId = res.body.data.id;
  });

  it('POST /api/v1/applications creates an application linked to company with initial StageHistory', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        roleTitle: 'Senior Backend Engineer',
        companyId,
        location: 'Remote',
        salaryMin: 120000,
        salaryMax: 150000,
        currency: 'usd',
      })
      .expect(201);

    expect(res.body.data.roleTitle).toBe('Senior Backend Engineer');
    expect(res.body.data.stage).toBe(ApplicationStage.SAVED);
    expect(res.body.data.stageHistory).toHaveLength(1);
    applicationId = res.body.data.id;
  });

  it('PATCH /api/v1/applications/:id updates application metadata and rejects unknown fields', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/applications/${applicationId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ stage: ApplicationStage.OFFER })
      .expect(400);

    const res = await request(app.getHttpServer())
      .patch(`/api/v1/applications/${applicationId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ location: 'Hybrid - NYC' })
      .expect(200);

    expect(res.body.data.location).toBe('Hybrid - NYC');
  });

  it('PATCH /api/v1/applications/:id/stage transitions stage transactionally and blocks invalid transitions', async () => {
    await request(app.getHttpServer())
      .patch(`/api/v1/applications/${applicationId}/stage`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ stage: ApplicationStage.ACCEPTED })
      .expect(400);

    const res = await request(app.getHttpServer())
      .patch(`/api/v1/applications/${applicationId}/stage`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ stage: ApplicationStage.APPLIED, note: 'Submitted online' })
      .expect(200);

    expect(res.body.data.stage).toBe(ApplicationStage.APPLIED);
    expect(res.body.data.stageHistory).toHaveLength(2);
  });

  it('GET /api/v1/applications lists applications with pagination metadata', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/applications?page=1&limit=10')
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);

    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta.total).toBe(1);
  });

  it('POST /api/v1/tasks creates linked and general tasks and schedules BullMQ reminders', async () => {
    const dueAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();

    const linkedRes = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        title: 'Prepare technical interview',
        description: 'Review NestJS and Redis patterns',
        applicationId,
        dueAt,
        priority: 'HIGH',
      })
      .expect(201);

    linkedTaskId = linkedRes.body.data.id;
    expect(linkedRes.body.data.applicationId).toBe(applicationId);
    expect(mockQueue.jobs.has(getReminderJobId(linkedTaskId))).toBe(true);

    const generalRes = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        title: 'Update portfolio website',
        dueAt: new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString(),
      })
      .expect(201);

    generalTaskId = generalRes.body.data.id;
    expect(generalRes.body.data.applicationId).toBeNull();
    expect(mockQueue.jobs.has(getReminderJobId(generalTaskId))).toBe(true);
  });

  it('GET /api/v1/tasks filters by done/applicationId, sorts by dueAt, and GET :id retrieves single task', async () => {
    const listRes = await request(app.getHttpServer())
      .get(`/api/v1/tasks?done=false&applicationId=${applicationId}&page=1&limit=10`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);

    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].id).toBe(linkedTaskId);

    const singleRes = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${linkedTaskId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);

    expect(singleRes.body.data.title).toBe('Prepare technical interview');
  });

  it('PATCH /api/v1/tasks/:id reschedules reminder on dueAt change and cancels on completion', async () => {
    const newDueAt = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();

    const updatedRes = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${linkedTaskId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ dueAt: newDueAt })
      .expect(200);

    expect(updatedRes.body.data.dueAt).toBe(newDueAt);
    const rescheduledJob = mockQueue.jobs.get(getReminderJobId(linkedTaskId));
    expect(rescheduledJob?.data.scheduledForDueAt).toBe(newDueAt);

    // Complete general task -> reminder must be cancelled
    await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${generalTaskId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ done: true })
      .expect(200);

    expect(mockQueue.jobs.has(getReminderJobId(generalTaskId))).toBe(false);
  });

  it('GET /api/v1/tasks/:id/calendar exports valid UTC ICS calendar file', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${linkedTaskId}/calendar`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);

    const unfolded = res.text.replace(/\r?\n[ \t]/g, '');
    expect(res.headers['content-type']).toContain('text/calendar');
    expect(res.headers['content-disposition']).toContain(`task-${linkedTaskId}.ics`);
    expect(unfolded).toContain('BEGIN:VCALENDAR');
    expect(unfolded).toContain(`UID:task-${linkedTaskId}@jobtracker.local`);
    expect(unfolded).toContain('SUMMARY:Prepare technical interview');
    expect(unfolded).toContain('DURATION:PT30M');
    expect(unfolded).toContain('Senior Backend Engineer at Acme Corp');
  });

  it('Prevents User B from accessing User A companies, applications, tasks, or calendar export', async () => {
    const regB = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'bob@example.com',
        password: 'AnotherStrongPassword123!',
      })
      .expect(201);

    userBToken = regB.body.data.accessToken;

    await request(app.getHttpServer())
      .get(`/api/v1/companies/${companyId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ roleTitle: 'Cross-Tenant Probe', companyId })
      .expect(404);

    await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ title: 'Cross-tenant task link', applicationId })
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/tasks/${linkedTaskId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/tasks/${linkedTaskId}/calendar`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${linkedTaskId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);
  });

  it('DELETE /api/v1/applications/:id cleans up linked task reminders while preserving unrelated tasks', async () => {
    expect(mockQueue.jobs.has(getReminderJobId(linkedTaskId))).toBe(true);

    await request(app.getHttpServer())
      .delete(`/api/v1/applications/${applicationId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);

    // Linked task & its reminder job are cleaned up
    expect(mockQueue.jobs.has(getReminderJobId(linkedTaskId))).toBe(false);
    await request(app.getHttpServer())
      .get(`/api/v1/tasks/${linkedTaskId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(404);

    // Unrelated general task is preserved
    const generalCheck = await request(app.getHttpServer())
      .get(`/api/v1/tasks/${generalTaskId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(generalCheck.body.data.id).toBe(generalTaskId);
  });

  it('DELETE /api/v1/tasks/:id deletes task and cancels any scheduled reminder job', async () => {
    const dueAt = new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString();
    const created = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ title: 'Temporary task', dueAt })
      .expect(201);

    const tempId = created.body.data.id;
    expect(mockQueue.jobs.has(getReminderJobId(tempId))).toBe(true);

    await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${tempId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);

    expect(mockQueue.jobs.has(getReminderJobId(tempId))).toBe(false);
  });

  it('Contacts CRUD, application-contact associations, duplicate/cross-user protection, and safe unlink', async () => {
    const contactRes = await request(app.getHttpServer())
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        name: 'Taylor Hiring',
        companyId,
        email: 'Taylor@Acme.com',
        roleTitle: 'Technical Recruiter',
        linkedinUrl: 'https://linkedin.com/in/taylor',
      })
      .expect(201);

    const contactId = contactRes.body.data.id;
    expect(contactRes.body.data.email).toBe('taylor@acme.com');

    // User B cannot create a contact linked to User A company or read User A contact
    await request(app.getHttpServer())
      .post('/api/v1/contacts')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ name: 'Cross-tenant', companyId })
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/contacts/${contactId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    // Search & filter
    const listContacts = await request(app.getHttpServer())
      .get(`/api/v1/contacts?companyId=${companyId}&search=taylor`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(listContacts.body.data).toHaveLength(1);

    // Create a fresh application to test associations + notes
    const appRes = await request(app.getHttpServer())
      .post('/api/v1/applications')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ roleTitle: 'Staff Engineer', companyId })
      .expect(201);
    const app2Id = appRes.body.data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/applications/${app2Id}/contacts`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ contactId, relationship: 'Recruiter' })
      .expect(201);

    // Duplicate association rejected with 409
    await request(app.getHttpServer())
      .post(`/api/v1/applications/${app2Id}/contacts`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ contactId })
      .expect(409);

    // Cross-user association rejected with 404
    await request(app.getHttpServer())
      .post(`/api/v1/applications/${app2Id}/contacts`)
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ contactId })
      .expect(404);

    const appContactsList = await request(app.getHttpServer())
      .get(`/api/v1/applications/${app2Id}/contacts`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(appContactsList.body.data).toHaveLength(1);

    // Unlink preserves contact record
    await request(app.getHttpServer())
      .delete(`/api/v1/applications/${app2Id}/contacts/${contactId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/contacts/${contactId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);

    // Notes CRUD + cross-user protection
    const noteRes = await request(app.getHttpServer())
      .post('/api/v1/notes')
      .set('Authorization', `Bearer ${userAToken}`)
      .send({
        title: 'Screen Debrief',
        content: 'Strong fit on distributed systems',
        applicationId: app2Id,
        companyId,
      })
      .expect(201);
    const noteId = noteRes.body.data.id;

    await request(app.getHttpServer())
      .post('/api/v1/notes')
      .set('Authorization', `Bearer ${userBToken}`)
      .send({ content: 'Cross-tenant note', applicationId: app2Id })
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${userBToken}`)
      .expect(404);

    const notesList = await request(app.getHttpServer())
      .get(`/api/v1/notes?applicationId=${app2Id}&companyId=${companyId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
    expect(notesList.body.data).toHaveLength(1);

    const updatedNote = await request(app.getHttpServer())
      .patch(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .send({ content: 'Updated debrief notes' })
      .expect(200);
    expect(updatedNote.body.data.content).toBe('Updated debrief notes');

    await request(app.getHttpServer())
      .delete(`/api/v1/notes/${noteId}`)
      .set('Authorization', `Bearer ${userAToken}`)
      .expect(200);
  });
});
