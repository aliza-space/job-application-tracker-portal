import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiPaginatedRequest, apiRequest } from '../api-client';
import { Company } from '../types';

export interface CompaniesQueryParams {
  page?: number;
  limit?: number;
  search?: string;
}

export interface CreateCompanyInput {
  name: string;
  website?: string;
  industry?: string;
  location?: string;
  notes?: string;
}

export interface UpdateCompanyInput {
  name?: string;
  website?: string | null;
  industry?: string | null;
  location?: string | null;
  notes?: string | null;
}

export const companyKeys = {
  all: ['companies'] as const,
  list: (params: CompaniesQueryParams) => ['companies', 'list', params] as const,
  detail: (id: string) => ['companies', 'detail', id] as const,
};

function buildCompaniesQueryString(params: CompaniesQueryParams): string {
  const sp = new URLSearchParams();
  if (params.page) sp.set('page', String(params.page));
  if (params.limit) sp.set('limit', String(params.limit));
  if (params.search?.trim()) sp.set('search', params.search.trim());
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export function useCompanies(params: CompaniesQueryParams = {}) {
  return useQuery({
    queryKey: companyKeys.list(params),
    queryFn: () =>
      apiPaginatedRequest<Company>(`/companies${buildCompaniesQueryString(params)}`),
  });
}

export function useCreateCompany() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateCompanyInput) =>
      apiRequest<Company>('/companies', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: companyKeys.all });
    },
  });
}

export function useUpdateCompany() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateCompanyInput }) =>
      apiRequest<Company>(`/companies/${id}`, {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: companyKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}

export function useDeleteCompany() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ id: string; deleted: boolean }>(`/companies/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: companyKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}
