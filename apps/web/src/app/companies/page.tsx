'use client';

import { useState } from 'react';
import { Building2, ExternalLink, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { CompanyFormDialog } from '@/components/companies/company-form-dialog';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { TableSkeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import { useCompanies, useDeleteCompany } from '@/lib/hooks/use-companies';
import { Company } from '@/lib/types';

export default function CompaniesPage() {
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [deletingCompany, setDeletingCompany] = useState<Company | null>(null);

  const companiesQuery = useCompanies({ page, limit: 12, search });
  const deleteMutation = useDeleteCompany();

  const companies = companiesQuery.data?.items ?? [];
  const meta = companiesQuery.data?.meta;

  const handleConfirmDelete = async () => {
    if (!deletingCompany) return;
    try {
      await deleteMutation.mutateAsync(deletingCompany.id);
      toast({
        title: 'Company deleted',
        description: 'Linked applications remain preserved with company unlinked.',
        variant: 'success',
      });
      setDeletingCompany(null);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Delete failed.';
      toast({ title: 'Error', description: msg, variant: 'error' });
    }
  };

  return (
    <AppShell>
      <PageHeader
        title="Companies"
        description="Organize target employers and link them to your job applications."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Companies' }]}
        actions={
          <Button
            size="sm"
            onClick={() => {
              setEditingCompany(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            <span>Add Company</span>
          </Button>
        }
      />

      <Card className="mb-5 p-4">
        <div className="relative max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label="Search companies"
            placeholder="Search by name, industry, location..."
            className="pl-9"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </Card>

      {companiesQuery.isError ? (
        <ErrorState
          message={
            companiesQuery.error instanceof ApiClientError
              ? companiesQuery.error.message
              : 'Failed to load companies.'
          }
          onRetry={() => void companiesQuery.refetch()}
        />
      ) : companiesQuery.isLoading ? (
        <Card>
          <TableSkeleton rows={5} />
        </Card>
      ) : companies.length === 0 ? (
        <EmptyState
          title="No companies added"
          description="Add a company to group your applications and track interview notes."
          icon={<Building2 className="h-5 w-5" />}
          action={
            <Button
              size="sm"
              onClick={() => {
                setEditingCompany(null);
                setFormOpen(true);
              }}
            >
              Add Company
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {companies.map((company) => (
              <Card key={company.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold">{company.name}</h2>
                      <p className="text-xs text-muted-foreground">
                        {company.industry ?? 'Industry not set'}
                        {company.location ? ` · ${company.location}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${company.name}`}
                        onClick={() => {
                          setEditingCompany(company);
                          setFormOpen(true);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${company.name}`}
                        onClick={() => setDeletingCompany(company)}
                      >
                        <Trash2 className="h-4 w-4 text-rose-600" />
                      </Button>
                    </div>
                  </div>

                  {company.notes ? (
                    <p className="mt-3 line-clamp-2 text-xs text-muted-foreground">
                      {company.notes}
                    </p>
                  ) : null}
                </div>

                <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                  <span>{company._count?.applications ?? 0} application(s)</span>
                  {company.website ? (
                    <a
                      href={company.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      <span>Website</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                </div>
              </Card>
            ))}
          </div>

          {meta && meta.totalPages > 1 ? (
            <div className="flex items-center justify-between text-xs text-muted-foreground">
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
        </div>
      )}

      <CompanyFormDialog
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingCompany(null);
        }}
        company={editingCompany}
      />

      <ConfirmDialog
        open={Boolean(deletingCompany)}
        onClose={() => setDeletingCompany(null)}
        onConfirm={handleConfirmDelete}
        isLoading={deleteMutation.isPending}
        title="Delete Company"
        description={`Delete "${deletingCompany?.name}"? Existing applications linked to this company will be kept with company unlinked.`}
      />
    </AppShell>
  );
}
