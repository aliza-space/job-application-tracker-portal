import { PaginationMeta } from '@tracker/shared';

export function okResponse<T>(data: T, meta?: PaginationMeta | Record<string, unknown>) {
  return meta ? { success: true as const, data, meta } : { success: true as const, data };
}

export function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
