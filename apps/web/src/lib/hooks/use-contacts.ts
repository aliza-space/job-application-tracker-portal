import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiPaginatedRequest, apiRequest } from '../api-client';
import { ApplicationContact, Contact } from '../types';

export interface ContactsQueryParams {
  page?: number;
  limit?: number;
  companyId?: string;
  search?: string;
}

export interface CreateContactInput {
  name: string;
  companyId?: string;
  email?: string;
  phone?: string;
  roleTitle?: string;
  linkedinUrl?: string;
}

export interface UpdateContactInput {
  name?: string;
  companyId?: string | null;
  email?: string | null;
  phone?: string | null;
  roleTitle?: string | null;
  linkedinUrl?: string | null;
}

export const contactKeys = {
  all: ['contacts'] as const,
  list: (params: ContactsQueryParams) => ['contacts', 'list', params] as const,
  detail: (id: string) => ['contacts', 'detail', id] as const,
  byApplication: (applicationId: string) =>
    ['applications', applicationId, 'contacts'] as const,
};

function buildContactsQueryString(params: ContactsQueryParams): string {
  const sp = new URLSearchParams();
  if (params.page) sp.set('page', String(params.page));
  if (params.limit) sp.set('limit', String(params.limit));
  if (params.companyId) sp.set('companyId', params.companyId);
  if (params.search?.trim()) sp.set('search', params.search.trim());
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export function useContacts(params: ContactsQueryParams = {}) {
  return useQuery({
    queryKey: contactKeys.list(params),
    queryFn: () =>
      apiPaginatedRequest<Contact>(`/contacts${buildContactsQueryString(params)}`),
  });
}

export function useCreateContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateContactInput) =>
      apiRequest<Contact>('/contacts', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: contactKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['companies'] });
    },
  });
}

export function useUpdateContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateContactInput }) =>
      apiRequest<Contact>(`/contacts/${id}`, {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: contactKeys.all });
      void queryClient.invalidateQueries({ queryKey: contactKeys.detail(vars.id) });
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}

export function useDeleteContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ id: string; deleted: boolean }>(`/contacts/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: contactKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
      void queryClient.invalidateQueries({ queryKey: ['companies'] });
    },
  });
}

export function useApplicationContacts(applicationId: string) {
  return useQuery({
    queryKey: contactKeys.byApplication(applicationId),
    queryFn: () =>
      apiRequest<ApplicationContact[]>(`/applications/${applicationId}/contacts`),
    enabled: Boolean(applicationId),
  });
}

export function useLinkApplicationContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      applicationId,
      contactId,
      relationship,
    }: {
      applicationId: string;
      contactId: string;
      relationship?: string;
    }) =>
      apiRequest<ApplicationContact>(`/applications/${applicationId}/contacts`, {
        method: 'POST',
        body: {
          contactId,
          ...(relationship?.trim() ? { relationship: relationship.trim() } : {}),
        },
      }),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: contactKeys.byApplication(vars.applicationId),
      });
      void queryClient.invalidateQueries({ queryKey: contactKeys.all });
    },
  });
}

export function useUnlinkApplicationContact() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      applicationId,
      contactId,
    }: {
      applicationId: string;
      contactId: string;
    }) =>
      apiRequest<{ applicationId: string; contactId: string; deleted: boolean }>(
        `/applications/${applicationId}/contacts/${contactId}`,
        { method: 'DELETE' },
      ),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({
        queryKey: contactKeys.byApplication(vars.applicationId),
      });
      void queryClient.invalidateQueries({ queryKey: contactKeys.all });
    },
  });
}
