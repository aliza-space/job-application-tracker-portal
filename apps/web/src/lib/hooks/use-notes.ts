import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiPaginatedRequest, apiRequest } from '../api-client';
import { NoteItem } from '../types';

export interface NotesQueryParams {
  page?: number;
  limit?: number;
  applicationId?: string;
  companyId?: string;
  search?: string;
}

export interface CreateNoteInput {
  title?: string;
  content: string;
  applicationId?: string;
  companyId?: string;
}

export interface UpdateNoteInput {
  title?: string | null;
  content?: string;
  applicationId?: string | null;
  companyId?: string | null;
}

export const noteKeys = {
  all: ['notes'] as const,
  list: (params: NotesQueryParams) => ['notes', 'list', params] as const,
  detail: (id: string) => ['notes', 'detail', id] as const,
};

function buildNotesQueryString(params: NotesQueryParams): string {
  const sp = new URLSearchParams();
  if (params.page) sp.set('page', String(params.page));
  if (params.limit) sp.set('limit', String(params.limit));
  if (params.applicationId) sp.set('applicationId', params.applicationId);
  if (params.companyId) sp.set('companyId', params.companyId);
  if (params.search?.trim()) sp.set('search', params.search.trim());
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export function useNotes(params: NotesQueryParams = {}) {
  return useQuery({
    queryKey: noteKeys.list(params),
    queryFn: () => apiPaginatedRequest<NoteItem>(`/notes${buildNotesQueryString(params)}`),
  });
}

export function useCreateNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateNoteInput) =>
      apiRequest<NoteItem>('/notes', {
        method: 'POST',
        body: payload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: noteKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}

export function useUpdateNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: UpdateNoteInput }) =>
      apiRequest<NoteItem>(`/notes/${id}`, {
        method: 'PATCH',
        body: payload,
      }),
    onSuccess: (_data, vars) => {
      void queryClient.invalidateQueries({ queryKey: noteKeys.all });
      void queryClient.invalidateQueries({ queryKey: noteKeys.detail(vars.id) });
    },
  });
}

export function useDeleteNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ id: string; deleted: boolean }>(`/notes/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: noteKeys.all });
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
    },
  });
}
