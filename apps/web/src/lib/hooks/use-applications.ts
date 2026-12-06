import {
  ApplicationOutcomeType,
  ApplicationStageType,
} from '@tracker/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiPaginatedRequest, apiRequest } from '../api-client';
import { Application } from '../types';

export interface ApplicationsQueryParams {
  page?: number;
  limit?: number;
  stage?: ApplicationStageType | '';
  outcome?: ApplicationOutcomeType | '';
  companyId?: string;
  search?: string;
}

export interface CreateApplicationInput {
  roleTitle: string;
  companyId?: string;
  jobUrl?: string;
  location?: string;
  salaryMin?: number;
  salaryMax?: number;
  currency?: string;
  description?: string;
  stage?: ApplicationStageType;
  outcome?: ApplicationOutcomeType;
  appliedAt?: string;
}

export interface UpdateApplicationInput {
  roleTitle?: string;
  companyId?: string | null;
  jobUrl?: string | null;
  location?: string | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  currency?: string | null;
  description?: string | null;
  outcome?: ApplicationOutcomeType;
  appliedAt?: string | null;
}

export interface UpdateApplicationStageInput {
  stage: ApplicationStageType;
  outcome?: ApplicationOutcomeType;
  note?: string;
}

export const applicationKeys = {
  all: ['applications'] as const,
  list: (params: ApplicationsQueryParams) => ['applications', 'list', params] as const,
  detail: (id: string) => ['applications', 'detail', id] as const,
};

function buildApplicationsQueryString(params: ApplicationsQueryParams): string {
  const sp = new URLSearchParams();
  if (params.page) sp.set('page', String(params.page));
  if (params.limit) sp.set('limit', String(params.limit));
  if (params.stage) sp.set('stage', params.stage);
  if (params.outcome) sp.set('outcome', params.outcome);
  if (params.companyId) sp.set('companyId', params.companyId);
  if (params.search?.trim()) sp.set('search', params.search.trim());
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export function useApplications(params: ApplicationsQueryParams = {}) {
  return useQuery({
    queryKey: applicationKeys.list(params),
    queryFn: () =>
      apiPaginatedRequest<Application>(
        `/applications${buildApplicationsQueryString(params)}`,
      ),
  });
}

export function useApplication(id: string) {
  return useQuery({
    queryKey: applicationKeys.detail(id),
    queryFn: () => apiRequest<Application>(`/applications/${id}`),
    enabled: Boolean(id),
  });
}

export function useCreateApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateApplicationInput) =>
      apiRequest<Application>('/applications', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: applicationKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['companies'] });
    },
  });
}

export function useUpdateApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateApplicationInput }) =>
      apiRequest<Application>(`/applications/${id}`, {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: applicationKeys.all });
      void queryClient.invalidateQueries({ queryKey: applicationKeys.detail(vars.id) });
    },
  });
}

export function useUpdateApplicationStage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateApplicationStageInput }) =>
      apiRequest<Application>(`/applications/${id}/stage`, {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: applicationKeys.all });
      void queryClient.invalidateQueries({ queryKey: applicationKeys.detail(vars.id) });
    },
  });
}

export function useDeleteApplication() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ id: string; deleted: boolean }>(`/applications/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: applicationKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['companies'] });
    },
  });
}
