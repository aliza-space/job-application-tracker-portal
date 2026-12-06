'use client';

import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { TASK_PRIORITIES, TaskPriorityType } from '@tracker/shared';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { useApplications } from '@/lib/hooks/use-applications';
import { useCreateTask, useUpdateTask } from '@/lib/hooks/use-tasks';
import { TaskItem } from '@/lib/types';
import { toDatetimeLocalValue } from '@/lib/utils';

const taskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required.').max(200),
  description: z.string().max(3000).optional(),
  applicationId: z.string().optional(),
  dueAt: z.string().optional(),
  priority: z.enum(TASK_PRIORITIES),
});

type TaskFormValues = z.infer<typeof taskSchema>;

interface TaskFormDialogProps {
  open: boolean;
  onClose: () => void;
  task?: TaskItem | null;
  defaultApplicationId?: string;
}

export function TaskFormDialog({
  open,
  onClose,
  task,
  defaultApplicationId,
}: TaskFormDialogProps) {
  const isEditing = Boolean(task);
  const { toast } = useToast();
  const { data: appsData } = useApplications({ limit: 100 });
  const createMutation = useCreateTask();
  const updateMutation = useUpdateTask();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskSchema),
    defaultValues: {
      title: '',
      description: '',
      applicationId: defaultApplicationId ?? '',
      dueAt: '',
      priority: 'MEDIUM',
    },
  });

  useEffect(() => {
    if (!open) return;
    if (task) {
      reset({
        title: task.title,
        description: task.description ?? '',
        applicationId: task.applicationId ?? '',
        dueAt: toDatetimeLocalValue(task.dueAt),
        priority: task.priority,
      });
    } else {
      reset({
        title: '',
        description: '',
        applicationId: defaultApplicationId ?? '',
        dueAt: '',
        priority: 'MEDIUM',
      });
    }
  }, [open, task, defaultApplicationId, reset]);

  const onSubmit = async (values: TaskFormValues) => {
    try {
      const dueIso = values.dueAt ? new Date(values.dueAt).toISOString() : undefined;

      if (task) {
        await updateMutation.mutateAsync({
          id: task.id,
          payload: {
            title: values.title,
            description: values.description?.trim() ? values.description.trim() : null,
            applicationId: values.applicationId ? values.applicationId : null,
            dueAt: dueIso ?? null,
            priority: values.priority as TaskPriorityType,
          },
        });
        toast({ title: 'Task updated', variant: 'success' });
      } else {
        await createMutation.mutateAsync({
          title: values.title,
          ...(values.description?.trim() ? { description: values.description.trim() } : {}),
          ...(values.applicationId ? { applicationId: values.applicationId } : {}),
          ...(dueIso ? { dueAt: dueIso } : {}),
          priority: values.priority as TaskPriorityType,
        });
        toast({ title: 'Task created', variant: 'success' });
      }
      onClose();
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Failed to save task.';
      toast({ title: 'Error', description: message, variant: 'error' });
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={isEditing ? 'Edit Task' : 'New Task'}
      description="Tasks with future due dates automatically schedule a BullMQ reminder 30 minutes prior."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="task-title">Title *</Label>
          <Input id="task-title" placeholder="Prepare system design round" {...register('title')} />
          {errors.title ? (
            <p className="text-xs text-rose-600">{errors.title.message}</p>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="task-priority">Priority</Label>
            <Select id="task-priority" {...register('priority')}>
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="task-dueAt">Due Date & Time</Label>
            <Input id="task-dueAt" type="datetime-local" {...register('dueAt')} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="task-applicationId">Linked Application (optional)</Label>
          <Select id="task-applicationId" {...register('applicationId')}>
            <option value="">General task (no application)</option>
            {(appsData?.items ?? []).map((app) => (
              <option key={app.id} value={app.id}>
                {app.roleTitle}
                {app.company?.name ? ` — ${app.company.name}` : ''}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="task-description">Description</Label>
          <Textarea
            id="task-description"
            placeholder="Notes, links, or checklist items..."
            {...register('description')}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Task'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
