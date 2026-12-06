'use client';

import { useState } from 'react';
import {
  ExternalLink,
  Mail,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { ContactFormDialog } from '@/components/contacts/contact-form-dialog';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/layout/page-header';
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
import { useCompanies } from '@/lib/hooks/use-companies';
import { useContacts, useDeleteContact } from '@/lib/hooks/use-contacts';
import { Contact } from '@/lib/types';

export default function ContactsPage() {
  const { toast } = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [deletingContact, setDeletingContact] = useState<Contact | null>(null);

  const companiesQuery = useCompanies({ limit: 100 });
  const contactsQuery = useContacts({
    page,
    limit: 12,
    companyId: companyFilter || undefined,
    search,
  });
  const deleteMutation = useDeleteContact();

  const contacts = contactsQuery.data?.items ?? [];
  const meta = contactsQuery.data?.meta;

  const handleConfirmDelete = async () => {
    if (!deletingContact) return;
    try {
      await deleteMutation.mutateAsync(deletingContact.id);
      toast({ title: 'Contact deleted', variant: 'success' });
      setDeletingContact(null);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Delete failed.';
      toast({ title: 'Error', description: msg, variant: 'error' });
    }
  };

  return (
    <AppShell>
      <PageHeader
        title="Contacts"
        description="Manage recruiters, hiring managers, and referrals across your job search."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Contacts' }]}
        actions={
          <Button
            size="sm"
            onClick={() => {
              setEditingContact(null);
              setFormOpen(true);
            }}
          >
            <Plus className="h-4 w-4" />
            <span>Add Contact</span>
          </Button>
        }
      />

      <Card className="mb-5 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Search contacts"
              placeholder="Search name, email, role, or company..."
              className="pl-9"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <Select
            aria-label="Filter contacts by company"
            value={companyFilter}
            onChange={(e) => {
              setCompanyFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All companies</option>
            {(companiesQuery.data?.items ?? []).map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </Select>
        </div>
      </Card>

      {contactsQuery.isError ? (
        <ErrorState
          message={
            contactsQuery.error instanceof ApiClientError
              ? contactsQuery.error.message
              : 'Failed to load contacts.'
          }
          onRetry={() => void contactsQuery.refetch()}
        />
      ) : contactsQuery.isLoading ? (
        <Card>
          <TableSkeleton rows={5} />
        </Card>
      ) : contacts.length === 0 ? (
        <EmptyState
          title="No contacts found"
          description={
            search || companyFilter
              ? 'Try clearing your search or company filter.'
              : 'Add recruiters, hiring managers, or referrals to link them with applications.'
          }
          icon={<Users className="h-5 w-5" />}
          action={
            <Button
              size="sm"
              onClick={() => {
                setEditingContact(null);
                setFormOpen(true);
              }}
            >
              Add Contact
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {contacts.map((contact) => (
              <Card key={contact.id} className="flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold">{contact.name}</h2>
                      <p className="text-xs text-muted-foreground">
                        {contact.roleTitle ?? 'Role not specified'}
                        {contact.company?.name ? ` · ${contact.company.name}` : ''}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${contact.name}`}
                        onClick={() => {
                          setEditingContact(contact);
                          setFormOpen(true);
                        }}
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${contact.name}`}
                        onClick={() => setDeletingContact(contact)}
                      >
                        <Trash2 className="h-4 w-4 text-rose-600" />
                      </Button>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1.5 text-xs text-muted-foreground">
                    {contact.email ? (
                      <div className="flex items-center gap-1.5">
                        <Mail className="h-3.5 w-3.5 shrink-0" />
                        <a
                          href={`mailto:${contact.email}`}
                          className="truncate text-primary hover:underline"
                        >
                          {contact.email}
                        </a>
                      </div>
                    ) : null}
                    {contact.phone ? (
                      <div className="flex items-center gap-1.5">
                        <Phone className="h-3.5 w-3.5 shrink-0" />
                        <span>{contact.phone}</span>
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                  <span>{contact._count?.applications ?? 0} linked application(s)</span>
                  {contact.linkedinUrl ? (
                    <a
                      href={contact.linkedinUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      <span>Profile</span>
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

      <ContactFormDialog
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingContact(null);
        }}
        contact={editingContact}
      />

      <ConfirmDialog
        open={Boolean(deletingContact)}
        onClose={() => setDeletingContact(null)}
        onConfirm={handleConfirmDelete}
        isLoading={deleteMutation.isPending}
        title="Delete Contact"
        description={`Delete "${deletingContact?.name}"? Application associations will be unlinked without deleting applications.`}
      />
    </AppShell>
  );
}
