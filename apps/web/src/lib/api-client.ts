import { PaginationMeta } from '@tracker/shared';
import { clearAccessToken, getAccessToken } from './auth-storage';
import { ApiErrorPayload, PaginatedResponse } from './types';

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1'
).replace(/\/$/, '');

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly details?: string[];

  constructor(statusCode: number, message: string, details?: string[]) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.details = details;
  }
}

type UnauthorizedListener = () => void;
let unauthorizedListener: UnauthorizedListener | null = null;

export function setOnUnauthorizedListener(listener: UnauthorizedListener | null): void {
  unauthorizedListener = listener;
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  skipAuth?: boolean;
}

function extractErrorMessage(payload: Partial<ApiErrorPayload> | null, status: number): {
  message: string;
  details?: string[];
} {
  if (!payload || !payload.message) {
    return { message: `Request failed with status ${status}` };
  }
  if (Array.isArray(payload.message)) {
    return {
      message: payload.message[0] ?? `Request failed with status ${status}`,
      details: payload.message,
    };
  }
  return { message: payload.message };
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const result = await apiRequestWithMeta<T>(path, options);
  return result.data;
}

export async function apiRequestWithMeta<T>(
  path: string,
  options: RequestOptions = {},
): Promise<{ data: T; meta?: PaginationMeta }> {
  const { body, skipAuth = false, headers: customHeaders, ...rest } = options;

  const headers = new Headers(customHeaders);
  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!skipAuth) {
    const token = getAccessToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Network error while connecting to the API server.';
    throw new ApiClientError(0, `Unable to reach API (${API_BASE_URL}): ${msg}`);
  }

  let json: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    json = await response.json();
  }

  if (!response.ok) {
    if (response.status === 401 && !skipAuth) {
      clearAccessToken();
      unauthorizedListener?.();
    }
    const errPayload = (json as Partial<ApiErrorPayload> | null) ?? null;
    const { message, details } = extractErrorMessage(errPayload, response.status);
    throw new ApiClientError(response.status, message, details);
  }

  const envelope = json as { data: T; meta?: PaginationMeta };
  return {
    data: envelope.data,
    meta: envelope.meta,
  };
}

export async function apiPaginatedRequest<T>(
  path: string,
): Promise<PaginatedResponse<T>> {
  const result = await apiRequestWithMeta<T[]>(path);
  return {
    items: result.data,
    meta: result.meta ?? {
      page: 1,
      limit: result.data.length,
      total: result.data.length,
      totalPages: 1,
    },
  };
}

export async function downloadTaskCalendar(taskId: string): Promise<void> {
  const token = getAccessToken();
  const headers = new Headers();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}/tasks/${taskId}/calendar`, {
    method: 'GET',
    headers,
  });

  if (!response.ok) {
    if (response.status === 401) {
      clearAccessToken();
      unauthorizedListener?.();
    }
    let message = `Calendar export failed (${response.status})`;
    try {
      const errJson = (await response.json()) as Partial<ApiErrorPayload>;
      message = extractErrorMessage(errJson, response.status).message;
    } catch {
      // Ignore non-JSON body.
    }
    throw new ApiClientError(response.status, message);
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') ?? '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] ?? `task-${taskId}.ics`;

  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
