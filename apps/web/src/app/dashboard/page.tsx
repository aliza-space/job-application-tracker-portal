'use client';

import Link from 'next/link';
import {
  APPLICATION_STAGES,
  ApplicationStageType,
} from '@tracker/shared';
import {
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Info,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/layout/page-header';
import { OutcomeBadge, PriorityBadge, StageBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton, TableSkeleton } from '@/components/ui/skeleton';
import { ApiClientError } from '@/lib/api-client';
import { useApplications } from '@/lib/hooks/use-applications';
import { useTasks } from '@/lib/hooks/use-tasks';
import { formatDate, formatDateTime, STAGE_LABELS } from '@/lib/utils';

const INTERVIEW_STAGES: readonly ApplicationStageType[] = ['OA', 'SCREEN', 'TECH', 'HM'];

export default function DashboardPage() {
  const appsQuery = useApplications({ page: 1, limit: 100 });
  const tasksQuery = useTasks({ page: 1, limit: 10, done: false, sortBy: 'dueAt', sortOrder: 'asc' });

  const apps = appsQuery.data?.items ?? [];
  const totalApplications = appsQuery.data?.meta.total ?? 0;
  const isTruncated = totalApplications > apps.length;

  const activeCount = apps.filter((a) => a.outcome === 'ACTIVE').length;
  const interviewCount = apps.filter((a) => INTERVIEW_STAGES.includes(a.stage)).length;
  const offerCount = apps.filter(
    (a) => a.stage === 'OFFER' || a.stage === 'ACCEPTED' || a.outcome === 'ACCEPTED',
  ).length;
  const rejectionCount = apps.filter(
    (a) => a.stage === 'REJECT' || a.outcome === 'REJECTED',
  ).length;

  const stageCounts = APPLICATION_STAGES.map((stage) => ({
    stage,
    label: STAGE_LABELS[stage],
    count: apps.filter((a) => a.stage === stage).length,
  }));

  const recentApps = apps.slice(0, 5);
  const upcomingTasks = tasksQuery.data?.items ?? [];

  return (
    <AppShell>
      <PageHeader
        title="Dashboard"
        description="Overview of your active job search pipeline and upcoming tasks."
        breadcrumbs={[{ label: 'Dashboard' }]}
        actions={
          <>
            <Link href="/applications">
              <Button variant="outline" size="sm">
                View Applications
              </Button>
            </Link>
            <Link href="/applications/kanban">
              <Button size="sm">Open Kanban</Button>
            </Link>
          </>
        }
      />

      {isTruncated ? (
        <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Showing summary counts computed across the first {apps.length} of {totalApplications}{' '}
            applications. A dedicated backend <code>GET /api/v1/analytics/summary</code> endpoint
            is not yet implemented for server-side full-dataset aggregation.
          </span>
        </div>
      ) : null}

      {appsQuery.isError ? (
        <ErrorState
          message={
            appsQuery.error instanceof ApiClientError
              ? appsQuery.error.message
              : 'Failed to load dashboard metrics.'
          }
          onRetry={() => void appsQuery.refetch()}
        />
      ) : (
        <>
          {/* KPI Cards */}
          <section aria-label="Pipeline metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Total Applications</CardDescription>
                <Briefcase className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                {appsQuery.isLoading ? (
                  <Skeleton className="h-8 w-16" />
                ) : (
                  <p className="text-2xl font-bold">{totalApplications}</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Active</CardDescription>
                <Sparkles className="h-4 w-4 text-blue-600" />
              </CardHeader>
              <CardContent>
                {appsQuery.isLoading ? (
                  <Skeleton className="h-8 w-16" />
                ) : (
                  <p className="text-2xl font-bold">{activeCount}</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Interviews</CardDescription>
                <Users className="h-4 w-4 text-violet-600" />
              </CardHeader>
              <CardContent>
                {appsQuery.isLoading ? (
                  <Skeleton className="h-8 w-16" />
                ) : (
                  <p className="text-2xl font-bold">{interviewCount}</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Offers</CardDescription>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </CardHeader>
              <CardContent>
                {appsQuery.isLoading ? (
                  <Skeleton className="h-8 w-16" />
                ) : (
                  <p className="text-2xl font-bold">{offerCount}</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardDescription>Rejections</CardDescription>
                <XCircle className="h-4 w-4 text-rose-600" />
              </CardHeader>
              <CardContent>
                {appsQuery.isLoading ? (
                  <Skeleton className="h-8 w-16" />
                ) : (
                  <p className="text-2xl font-bold">{rejectionCount}</p>
                )}
              </CardContent>
            </Card>
          </section>

          {/* Main Grid */}
          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            {/* Stage Distribution */}
            <Card className="lg:col-span-1">
              <CardHeader>
                <CardTitle>Stage Distribution</CardTitle>
                <CardDescription>Current breakdown across pipeline stages</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {appsQuery.isLoading ? (
                  <TableSkeleton rows={5} />
                ) : apps.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No applications yet. Create your first application to see stage distribution.
                  </p>
                ) : (
                  stageCounts.map((item) => {
                    const pct = apps.length > 0 ? Math.round((item.count / apps.length) * 100) : 0;
                    return (
                      <div key={item.stage} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium">{item.label}</span>
                          <span className="text-muted-foreground">
                            {item.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
                          <div
                            className="h-full rounded-full bg-primary transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            {/* Recent Applications */}
            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Recent Application Activity</CardTitle>
                  <CardDescription>Most recently updated applications</CardDescription>
                </div>
                <Link href="/applications" className="text-xs font-medium text-primary hover:underline">
                  See all
                </Link>
              </CardHeader>
              <CardContent>
                {appsQuery.isLoading ? (
                  <TableSkeleton rows={4} />
                ) : recentApps.length === 0 ? (
                  <EmptyState
                    title="No applications tracked yet"
                    description="Add an application to start tracking interviews, stages, and outcomes."
                    action={
                      <Link href="/applications">
                        <Button size="sm">Add Application</Button>
                      </Link>
                    }
                  />
                ) : (
                  <div className="divide-y">
                    {recentApps.map((app) => (
                      <div
                        key={app.id}
                        className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/applications/${app.id}`}
                            className="truncate text-sm font-semibold hover:text-primary hover:underline"
                          >
                            {app.roleTitle}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            {app.company?.name ?? 'Independent / Unlinked'} · Updated{' '}
                            {formatDate(app.updatedAt)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StageBadge stage={app.stage} />
                          <OutcomeBadge outcome={app.outcome} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Upcoming Tasks */}
          <Card className="mt-6">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Upcoming Tasks</CardTitle>
                <CardDescription>Incomplete tasks ordered by due date</CardDescription>
              </div>
              <Link href="/tasks" className="text-xs font-medium text-primary hover:underline">
                Manage tasks
              </Link>
            </CardHeader>
            <CardContent>
              {tasksQuery.isError ? (
                <ErrorState
                  message={
                    tasksQuery.error instanceof ApiClientError
                      ? tasksQuery.error.message
                      : 'Unable to load upcoming tasks.'
                  }
                  onRetry={() => void tasksQuery.refetch()}
                />
              ) : tasksQuery.isLoading ? (
                <TableSkeleton rows={3} />
              ) : upcomingTasks.length === 0 ? (
                <EmptyState
                  title="All caught up"
                  description="You have no pending tasks right now."
                  icon={<CalendarClock className="h-5 w-5" />}
                  action={
                    <Link href="/tasks">
                      <Button size="sm" variant="outline">
                        Create Task
                      </Button>
                    </Link>
                  }
                />
              ) : (
                <div className="divide-y">
                  {upcomingTasks.map((task) => {
                    const isOverdue =
                      Boolean(task.dueAt) && new Date(task.dueAt!).getTime() < Date.now();
                    return (
                      <div
                        key={task.id}
                        className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-sm font-medium">{task.title}</p>
                          <p className="text-xs text-muted-foreground">
                            {task.application
                              ? `${task.application.roleTitle}${
                                  task.application.company?.name
                                    ? ` · ${task.application.company.name}`
                                    : ''
                                }`
                              : 'General task'}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <PriorityBadge priority={task.priority} />
                          <span
                            className={`text-xs ${
                              isOverdue ? 'font-semibold text-rose-600' : 'text-muted-foreground'
                            }`}
                          >
                            {isOverdue ? 'Overdue · ' : ''}
                            {formatDateTime(task.dueAt)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </AppShell>
  );
}
