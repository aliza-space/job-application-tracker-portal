import { TaskPriorityType } from '@tracker/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiPaginatedRequest, apiRequest } from '../api-client';
import { TaskItem } from '../types';

export interface TasksQueryParams {
  page?: number;
  limit?: number;
  done?: boolean;
  applicationId?: string;
  priority?: TaskPriorityType | '';
  sortBy?: 'dueAt' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  applicationId?: string;
  dueAt?: string;
  done?: boolean;
  priority?: TaskPriorityType;
}

export interface UpdateTaskInput {
  title?: string;
  description?: string | null;
  applicationId?: string | null;
  dueAt?: string | null;
  done?: boolean;
  priority?: TaskPriorityType;
}

export const taskKeys = {
  all: ['tasks'] as const,
  list: (params: TasksQueryParams) => ['tasks', 'list', params] as const,
  detail: (id: string) => ['tasks', 'detail', id] as const,
};

function buildTasksQueryString(params: TasksQueryParams): string {
  const sp = new URLSearchParams();
  if (params.page) sp.set('page', String(params.page));
  if (params.limit) sp.set('limit', String(params.limit));
  if (params.done !== undefined) sp.set('done', String(params.done));
  if (params.applicationId) sp.set('applicationId', params.applicationId);
  if (params.priority) sp.set('priority', params.priority);
  if (params.sortBy) sp.set('sortBy', params.sortBy);
  if (params.sortOrder) sp.set('sortOrder', params.sortOrder);
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export function useTasks(params: TasksQueryParams = {}) {
  return useQuery({
    queryKey: taskKeys.list(params),
    queryFn: () => apiPaginatedRequest<TaskItem>(`/tasks${buildTasksQueryString(params)}`),
  });
}

export function useCreateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateTaskInput) =>
      apiRequest<TaskItem>('/tasks', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: taskKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}

export function useUpdateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateTaskInput }) =>
      apiRequest<TaskItem>(`/tasks/${id}`, {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: taskKeys.all });
      void queryClient.invalidateQueries({ queryKey: taskKeys.detail(vars.id) });
    },
  });
}

export function useDeleteTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ id: string; deleted: boolean }>(`/tasks/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: taskKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}
