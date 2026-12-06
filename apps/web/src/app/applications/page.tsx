'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { APPLICATION_STAGES, ApplicationStageType } from '@tracker/shared';
import {
  ExternalLink,
  Kanban,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { ApplicationFormDialog } from '@/components/applications/application-form-dialog';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/layout/page-header';
import { OutcomeBadge, StageBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { TableSkeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { useApplications, useDeleteApplication } from '@/lib/hooks/use-applications';
import { useCompanies } from '@/lib/hooks/use-companies';
import { Application } from '@/lib/types';
import { formatDate, STAGE_LABELS } from '@/lib/utils';

type SortOption = 'updatedAt_desc' | 'appliedAt_desc' | 'roleTitle_asc';

export default function ApplicationsPage() {
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<ApplicationStageType | ''>('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('updatedAt_desc');

  const [formOpen, setFormOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<Application | null>(null);
  const [deletingApp, setDeletingApp] = useState<Application | null>(null);

  const companiesQuery = useCompanies({ limit: 100 });
  const appsQuery = useApplications({
    page,
    limit: 10,
    stage: stageFilter,
    companyId: companyFilter || undefined,
    search,
  });
  const deleteMutation = useDeleteApplication();

  const sortedItems = useMemo(() => {
    const list = [...(appsQuery.data?.items ?? [])];
    if (sortBy === 'roleTitle_asc') {
      list.sort((a, b) => a.roleTitle.localeCompare(b.roleTitle));
    } else if (sortBy === 'appliedAt_desc') {
      list.sort((a, b) => {
        const aTime = a.appliedAt ? new Date(a.appliedAt).getTime() : 0;
        const bTime = b.appliedAt ? new Date(b.appliedAt).getTime() : 0;
        return bTime - aTime;
      });
    } else {
      list.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
    }
    return list;
  }, [appsQuery.data?.items, sortBy]);

  const meta = appsQuery.data?.meta;

  const handleConfirmDelete = async () => {
    if (!deletingApp) return;
    try {
      await deleteMutation.mutateAsync(deletingApp.id);
      toast({
        title: 'Application deleted',
        description: 'Associated tasks and pending reminders were cleaned up.',
        variant: 'success',
      });
      setDeletingApp(null);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Delete failed.';
      toast({ title: 'Error', description: msg, variant: 'error' });
    }
  };

  return (
    <AppShell>
      <PageHeader
        title="Applications"
        description="Search, filter, and manage all your job applications."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Applications' }]}
        actions={
          <>
            <Link href="/applications/kanban">
              <Button variant="outline" size="sm">
                <Kanban className="h-4 w-4" />
                <span>Kanban Board</span>
              </Button>
            </Link>
            <Button
              size="sm"
              onClick={() => {
                setEditingApp(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              <span>Add Application</span>
            </Button>
          </>
        }
      />

      {/* Filter Bar */}
      <Card className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Search applications"
              placeholder="Search role, company, location..."
              className="pl-9"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <Select
            aria-label="Filter by stage"
            value={stageFilter}
            onChange={(e) => {
              setStageFilter(e.target.value as ApplicationStageType | '');
              setPage(1);
            }}
          >
            <option value="">All stages</option>
            {APPLICATION_STAGES.map((stage) => (
              <option key={stage} value={stage}>
                {STAGE_LABELS[stage]}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by company"
            value={companyFilter}
            onChange={(e) => {
              setCompanyFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All companies</option>
            {(companiesQuery.data?.items ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Sort applications"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
          >
            <option value="updatedAt_desc">Sort: Recently updated</option>
            <option value="appliedAt_desc">Sort: Applied date</option>
            <option value="roleTitle_asc">Sort: Role (A–Z)</option>
          </Select>
        </div>
      </Card>

      {appsQuery.isError ? (
        <ErrorState
          message={
            appsQuery.error instanceof ApiClientError
              ? appsQuery.error.message
              : 'Failed to load applications.'
          }
          onRetry={() => void appsQuery.refetch()}
        />
      ) : appsQuery.isLoading ? (
        <Card>
          <TableSkeleton rows={6} />
        </Card>
      ) : sortedItems.length === 0 ? (
        <EmptyState
          title="No matching applications"
          description={
            search || stageFilter || companyFilter
              ? 'Try clearing one or more filters to view all applications.'
              : 'Create your first application to start tracking your pipeline.'
          }
          action={
            <Button
              size="sm"
              onClick={() => {
                setEditingApp(null);
                setFormOpen(true);
              }}
            >
              Add Application
            </Button>
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Role & Company</th>
                  <th className="px-4 py-3 font-medium">Location</th>
                  <th className="px-4 py-3 font-medium">Stage</th>
                  <th className="px-4 py-3 font-medium">Outcome</th>
                  <th className="px-4 py-3 font-medium">Applied</th>
                  <th className="px-4 py-3 font-medium">Source Link</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {sortedItems.map((app) => (
                  <tr key={app.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3">
                      <Link
                        href={`/applications/${app.id}`}
                        className="font-semibold text-foreground hover:text-primary hover:underline"
                      >
                        {app.roleTitle}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        {app.company?.name ?? 'No company linked'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {app.location ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StageBadge stage={app.stage} />
                    </td>
                    <td className="px-4 py-3">
                      <OutcomeBadge outcome={app.outcome} />
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDate(app.appliedAt)}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {app.jobUrl ? (
                        <a
                          href={app.jobUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          <span>Posting</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit ${app.roleTitle}`}
                          onClick={() => {
                            setEditingApp(app);
                            setFormOpen(true);
                          }}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${app.roleTitle}`}
                          onClick={() => setDeletingApp(app)}
                        >
                          <Trash2 className="h-4 w-4 text-rose-600" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta ? (
            <div className="flex items-center justify-between border-t px-4 py-3 text-xs text-muted-foreground">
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

      <ApplicationFormDialog
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingApp(null);
        }}
        application={editingApp}
      />

      <ConfirmDialog
        open={Boolean(deletingApp)}
        onClose={() => setDeletingApp(null)}
        onConfirm={handleConfirmDelete}
        isLoading={deleteMutation.isPending}
        title="Delete Application"
        description={`Are you sure you want to delete "${deletingApp?.roleTitle}"? Linked tasks and pending reminders will also be removed.`}
      />
    </AppShell>
  );
}
