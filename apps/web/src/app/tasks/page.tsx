'use client';

import { useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Circle,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/layout/page-header';
import { TaskFormDialog } from '@/components/tasks/task-form-dialog';
import { Badge, PriorityBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Select } from '@/components/ui/select';
import { TableSkeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { ApiClientError, downloadTaskCalendar } from '@/lib/api-client';
import { useApplications } from '@/lib/hooks/use-applications';
import {
  useDeleteTask,
  useTasks,
  useUpdateTask,
} from '@/lib/hooks/use-tasks';
import { TaskItem } from '@/lib/types';
import { formatDateTime } from '@/lib/utils';

type DoneFilter = 'all' | 'pending' | 'completed';

export default function TasksPage() {
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [doneFilter, setDoneFilter] = useState<DoneFilter>('all');
  const [applicationFilter, setApplicationFilter] = useState('');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const [formOpen, setFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [deletingTask, setDeletingTask] = useState<TaskItem | null>(null);

  const appsQuery = useApplications({ limit: 100 });
  const tasksQuery = useTasks({
    page,
    limit: 15,
    done: doneFilter === 'all' ? undefined : doneFilter === 'completed',
    applicationId: applicationFilter || undefined,
    sortBy: 'dueAt',
    sortOrder,
  });

  const updateMutation = useUpdateTask();
  const deleteMutation = useDeleteTask();

  const tasks = tasksQuery.data?.items ?? [];
  const meta = tasksQuery.data?.meta;

  const handleToggleComplete = async (task: TaskItem) => {
    try {
      await updateMutation.mutateAsync({
        id: task.id,
        payload: { done: !task.done },
      });
      toast({
        title: !task.done ? 'Task completed' : 'Task reopened',
        description: !task.done
          ? 'Pending reminder cancelled.'
          : 'Reminder rescheduled if due date is in the future.',
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to update task.';
      toast({ title: 'Error', description: msg, variant: 'error' });
    }
  };

  const handleDownloadIcs = async (task: TaskItem) => {
    try {
      await downloadTaskCalendar(task.id);
      toast({ title: 'Calendar file downloaded', variant: 'success' });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to export calendar.';
      toast({ title: 'Export error', description: msg, variant: 'error' });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTask) return;
    try {
      await deleteMutation.mutateAsync(deletingTask.id);
      toast({ title: 'Task deleted', variant: 'success' });
      setDeletingTask(null);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Delete failed.';
      toast({ title: 'Error', description: msg, variant: 'error' });
    }
  };

  return (
    <AppShell>
      <PageHeader
        title="Tasks & Reminders"
        description="Manage follow-ups, interview prep, and .ics calendar reminders."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Tasks' }]}
        actions={
          <Button
            size="sm"
            onClick={() => {
              setEditingTask(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            <span>New Task</span>
          </Button>
        }
      />

      {/* Filter Bar */}
      <Card className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Select
            aria-label="Filter by completion status"
            value={doneFilter}
            onChange={(e) => {
              setDoneFilter(e.target.value as DoneFilter);
              setPage(1);
            }}
          >
            <option value="all">All tasks</option>
            <option value="pending">Pending only</option>
            <option value="completed">Completed only</option>
          </Select>

          <Select
            aria-label="Filter by application"
            value={applicationFilter}
            onChange={(e) => {
              setApplicationFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All applications & general</option>
            {(appsQuery.data?.items ?? []).map((app) => (
              <option key={app.id} value={app.id}>
                {app.roleTitle}
                {app.company?.name ? ` (${app.company.name})` : ''}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Sort by due date"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as 'asc' | 'desc')}
          >
            <option value="asc">Due date: Earliest first</option>
            <option value="desc">Due date: Latest first</option>
          </Select>
        </div>
      </Card>

      {tasksQuery.isError ? (
        <ErrorState
          message={
            tasksQuery.error instanceof ApiClientError
              ? tasksQuery.error.message
              : 'Failed to load tasks.'
          }
          onRetry={() => void tasksQuery.refetch()}
        />
      ) : tasksQuery.isLoading ? (
        <Card>
          <TableSkeleton rows={5} />
        </Card>
      ) : tasks.length === 0 ? (
        <EmptyState
          title="No tasks found"
          description={
            doneFilter !== 'all' || applicationFilter
              ? 'No tasks match your current filters.'
              : 'Create a task with a due date to automatically schedule a 30-minute reminder.'
          }
          action={
            <Button
              size="sm"
              onClick={() => {
                setEditingTask(null);
                setFormOpen(true);
              }}
            >
              Create Task
            </Button>
          }
        />
      ) : (
        <Card className="divide-y">
          {tasks.map((task) => {
            const isOverdue =
              !task.done &&
              Boolean(task.dueAt) &&
              new Date(task.dueAt!).getTime() < Date.now();

            return (
              <div
                key={task.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => void handleToggleComplete(task)}
                    disabled={updateMutation.isPending}
                    aria-label={
                      task.done
                        ? `Mark "${task.title}" incomplete`
                        : `Mark "${task.title}" complete`
                    }
                    className="mt-0.5 text-primary transition-transform hover:scale-105"
                  >
                    {task.done ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    ) : (
                      <Circle className="h-5 w-5 text-muted-foreground" />
                    )}
                  </button>

                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p
                        className={`text-sm font-semibold ${
                          task.done ? 'line-through text-muted-foreground' : 'text-foreground'
                        }`}
                      >
                        {task.title}
                      </p>
                      <PriorityBadge priority={task.priority} />
                      {isOverdue ? (
                        <Badge className="border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
                          <AlertCircle className="mr-1 h-3 w-3" />
                          Overdue
                        </Badge>
                      ) : null}
                    </div>

                    {task.description ? (
                      <p className="mt-1 text-xs text-muted-foreground">{task.description}</p>
                    ) : null}

                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <span>Due: {formatDateTime(task.dueAt)}</span>
                      <span>·</span>
                      <span>
                        {task.application
                          ? `${task.application.roleTitle}${
                              task.application.company?.name
                                ? ` at ${task.application.company.name}`
                                : ''
                            }`
                          : 'General task'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                  {task.dueAt ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void handleDownloadIcs(task)}
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      <span>.ics</span>
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${task.title}`}
                    onClick={() => {
                      setEditingTask(task);
                      setFormOpen(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${task.title}`}
                    onClick={() => setDeletingTask(task)}
                  >
                    <Trash2 className="h-4 w-4 text-rose-600" />
                  </Button>
                </div>
              </div>
            );
          })}

          {meta ? (
            <div className="flex items-center justify-between px-4 py-3 text-xs text-muted-foreground">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} total)
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </Card>
      )}

      <TaskFormDialog
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingTask(null);
        }}
        task={editingTask}
      />

      <ConfirmDialog
        open={Boolean(deletingTask)}
        onClose={() => setDeletingTask(null)}
        onConfirm={handleConfirmDelete}
        isLoading={deleteMutation.isPending}
        title="Delete Task"
        description={`Delete "${deletingTask?.title}" and cancel any pending reminder job?`}
      />
    </AppShell>
  );
}
