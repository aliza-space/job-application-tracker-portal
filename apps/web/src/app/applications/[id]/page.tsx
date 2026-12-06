'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ALLOWED_STAGE_TRANSITIONS, ApplicationStageType } from '@tracker/shared';
import {
  Building2,
  Calendar,
  CheckCircle2,
  Circle,
  ExternalLink,
  FileText,
  Link2,
  Pencil,
  Plus,
  StickyNote,
  Trash2,
  Unlink,
  Users,
} from 'lucide-react';
import { ApplicationFormDialog } from '@/components/applications/application-form-dialog';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/layout/page-header';
import { NoteFormDialog } from '@/components/notes/note-form-dialog';
import { TaskFormDialog } from '@/components/tasks/task-form-dialog';
import { OutcomeBadge, PriorityBadge, StageBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ErrorState } from '@/components/ui/error-state';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { TableSkeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { ApiClientError, downloadTaskCalendar } from '@/lib/api-client';
import {
  useApplication,
  useDeleteApplication,
  useUpdateApplicationStage,
} from '@/lib/hooks/use-applications';
import {
  useApplicationContacts,
  useContacts,
  useLinkApplicationContact,
  useUnlinkApplicationContact,
} from '@/lib/hooks/use-contacts';
import { useDeleteNote, useNotes } from '@/lib/hooks/use-notes';
import { useTasks, useUpdateTask } from '@/lib/hooks/use-tasks';
import { NoteItem } from '@/lib/types';
import { formatDate, formatDateTime, STAGE_LABELS } from '@/lib/utils';

export default function ApplicationDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();
  const id = params?.id ?? '';

  const appQuery = useApplication(id);
  const tasksQuery = useTasks({ applicationId: id, limit: 50, sortBy: 'dueAt', sortOrder: 'asc' });
  const appContactsQuery = useApplicationContacts(id);
  const allContactsQuery = useContacts({ limit: 100 });
  const notesQuery = useNotes({ applicationId: id, limit: 50 });

  const stageMutation = useUpdateApplicationStage();
  const deleteMutation = useDeleteApplication();
  const updateTaskMutation = useUpdateTask();
  const linkContactMutation = useLinkApplicationContact();
  const unlinkContactMutation = useUnlinkApplicationContact();
  const deleteNoteMutation = useDeleteNote();

  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [nextStage, setNextStage] = useState<ApplicationStageType | ''>('');
  const [stageNote, setStageNote] = useState('');

  const [selectedContactId, setSelectedContactId] = useState('');
  const [contactRelationship, setContactRelationship] = useState('');

  const [noteModalOpen, setNoteModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<NoteItem | null>(null);
  const [deletingNote, setDeletingNote] = useState<NoteItem | null>(null);

  const app = appQuery.data;
  const allowedNext = app ? ALLOWED_STAGE_TRANSITIONS[app.stage] ?? [] : [];
  const linkedContacts = appContactsQuery.data ?? [];
  const linkedContactIds = new Set(linkedContacts.map((c) => c.contactId));
  const availableContacts = (allContactsQuery.data?.items ?? []).filter(
    (c) => !linkedContactIds.has(c.id),
  );
  const notes = notesQuery.data?.items ?? [];

  const handleTransition = async () => {
    if (!app || !nextStage) return;
    try {
      await stageMutation.mutateAsync({
        id: app.id,
        payload: {
          stage: nextStage,
          ...(stageNote.trim() ? { note: stageNote.trim() } : {}),
        },
      });
      toast({
        title: 'Stage updated',
        description: `Moved to ${STAGE_LABELS[nextStage]}.`,
        variant: 'success',
      });
      setNextStage('');
      setStageNote('');
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Transition failed.';
      toast({ title: 'Error', description: msg, variant: 'error' });
    }
  };

  const handleDelete = async () => {
    if (!app) return;
    try {
      await deleteMutation.mutateAsync(app.id);
      toast({ title: 'Application deleted', variant: 'success' });
      router.replace('/applications');
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Delete failed.';
      toast({ title: 'Error', description: msg, variant: 'error' });
    }
  };

  const handleLinkContact = async () => {
    if (!app || !selectedContactId) return;
    try {
      await linkContactMutation.mutateAsync({
        applicationId: app.id,
        contactId: selectedContactId,
        relationship: contactRelationship,
      });
      toast({ title: 'Contact linked to application', variant: 'success' });
      setSelectedContactId('');
      setContactRelationship('');
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Unable to link contact.';
      toast({ title: 'Error', description: msg, variant: 'error' });
    }
  };

  const handleUnlinkContact = async (contactId: string) => {
    if (!app) return;
    try {
      await unlinkContactMutation.mutateAsync({
        applicationId: app.id,
        contactId,
      });
      toast({
        title: 'Contact unlinked',
        description: 'The contact record remains in your directory.',
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Unable to unlink contact.';
      toast({ title: 'Error', description: msg, variant: 'error' });
    }
  };

  const handleConfirmDeleteNote = async () => {
    if (!deletingNote) return;
    try {
      await deleteNoteMutation.mutateAsync(deletingNote.id);
      toast({ title: 'Note deleted', variant: 'success' });
      setDeletingNote(null);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.message : 'Failed to delete note.';
      toast({ title: 'Error', description: msg, variant: 'error' });
    }
  };

  return (
    <AppShell>
      {appQuery.isLoading ? (
        <Card>
          <TableSkeleton rows={6} />
        </Card>
      ) : appQuery.isError || !app ? (
        <ErrorState
          message={
            appQuery.error instanceof ApiClientError
              ? appQuery.error.message
              : 'Application could not be loaded.'
          }
          onRetry={() => void appQuery.refetch()}
        />
      ) : (
        <>
          <PageHeader
            title={app.roleTitle}
            description={app.company?.name ?? 'No company linked'}
            breadcrumbs={[
              { label: 'Dashboard', href: '/dashboard' },
              { label: 'Applications', href: '/applications' },
              { label: app.roleTitle },
            ]}
            actions={
              <>
                <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
                  <Pencil className="h-4 w-4" />
                  <span>Edit</span>
                </Button>
                <Button variant="destructive" size="sm" onClick={() => setDeleteOpen(true)}>
                  <Trash2 className="h-4 w-4" />
                  <span>Delete</span>
                </Button>
              </>
            }
          />

          <div className="grid gap-6 lg:grid-cols-3">
            {/* Left Column */}
            <div className="space-y-6 lg:col-span-2">
              {/* Role Info & Stage Control */}
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle>Application Overview</CardTitle>
                      <CardDescription>
                        Created {formatDate(app.createdAt)} · Applied {formatDate(app.appliedAt)}
                      </CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                      <StageBadge stage={app.stage} />
                      <OutcomeBadge outcome={app.outcome} />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <dl className="grid gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-muted-foreground">Location</dt>
                      <dd className="font-medium">{app.location ?? '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Compensation</dt>
                      <dd className="font-medium">
                        {app.salaryMin || app.salaryMax
                          ? `${app.currency ?? ''} ${app.salaryMin ?? '?'} – ${app.salaryMax ?? '?'}`
                          : '—'}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-xs text-muted-foreground">Job Posting URL</dt>
                      <dd>
                        {app.jobUrl ? (
                          <a
                            href={app.jobUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <span>{app.jobUrl}</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          '—'
                        )}
                      </dd>
                    </div>
                  </dl>

                  {app.description ? (
                    <div className="rounded-lg bg-muted/40 p-3 text-xs whitespace-pre-wrap">
                      {app.description}
                    </div>
                  ) : null}

                  {/* Stage Transition Box */}
                  <div className="border-t pt-4">
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Transition Stage
                    </p>
                    {allowedNext.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        This application is in a terminal stage ({STAGE_LABELS[app.stage]}).
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Select
                          aria-label="Next pipeline stage"
                          value={nextStage}
                          onChange={(e) =>
                            setNextStage(e.target.value as ApplicationStageType | '')
                          }
                          className="sm:w-52"
                        >
                          <option value="">Select next stage...</option>
                          {allowedNext.map((st) => (
                            <option key={st} value={st}>
                              {STAGE_LABELS[st]}
                            </option>
                          ))}
                        </Select>
                        <Input
                          placeholder="Optional transition note..."
                          value={stageNote}
                          onChange={(e) => setStageNote(e.target.value)}
                          className="flex-1"
                        />
                        <Button
                          disabled={!nextStage || stageMutation.isPending}
                          onClick={handleTransition}
                        >
                          {stageMutation.isPending ? 'Updating...' : 'Update Stage'}
                        </Button>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Stage History */}
              <Card>
                <CardHeader>
                  <CardTitle>Stage History</CardTitle>
                  <CardDescription>Immutable transition log recorded in PostgreSQL</CardDescription>
                </CardHeader>
                <CardContent>
                  {(app.stageHistory ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">No stage history entries.</p>
                  ) : (
                    <ol className="space-y-3 border-l pl-4">
                      {(app.stageHistory ?? []).map((entry) => (
                        <li key={entry.id} className="relative text-xs">
                          <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-primary" />
                          <div className="flex flex-wrap items-center gap-2 font-medium">
                            <span>
                              {entry.fromStage
                                ? `${STAGE_LABELS[entry.fromStage]} → ${STAGE_LABELS[entry.toStage]}`
                                : `Created in ${STAGE_LABELS[entry.toStage]}`}
                            </span>
                            <span className="text-muted-foreground">
                              · {formatDateTime(entry.changedAt)}
                            </span>
                          </div>
                          {entry.note ? (
                            <p className="mt-0.5 text-muted-foreground">{entry.note}</p>
                          ) : null}
                        </li>
                      ))}
                    </ol>
                  )}
                </CardContent>
              </Card>

              {/* Linked Tasks */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>Linked Tasks</CardTitle>
                    <CardDescription>Follow-ups and interview reminders for this role</CardDescription>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setTaskModalOpen(true)}>
                    <Plus className="h-4 w-4" />
                    <span>Add Task</span>
                  </Button>
                </CardHeader>
                <CardContent>
                  {tasksQuery.isLoading ? (
                    <TableSkeleton rows={3} />
                  ) : (tasksQuery.data?.items ?? []).length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No tasks linked to this application yet.
                    </p>
                  ) : (
                    <div className="divide-y">
                      {(tasksQuery.data?.items ?? []).map((task) => (
                        <div
                          key={task.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                        >
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                void updateTaskMutation.mutateAsync({
                                  id: task.id,
                                  payload: { done: !task.done },
                                })
                              }
                              aria-label={task.done ? 'Mark incomplete' : 'Mark complete'}
                              className="text-primary"
                            >
                              {task.done ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                              ) : (
                                <Circle className="h-4 w-4" />
                              )}
                            </button>
                            <div>
                              <p
                                className={`text-sm font-medium ${
                                  task.done ? 'line-through text-muted-foreground' : ''
                                }`}
                              >
                                {task.title}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {formatDateTime(task.dueAt)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <PriorityBadge priority={task.priority} />
                            {task.dueAt ? (
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => void downloadTaskCalendar(task.id)}
                                title="Download .ics"
                              >
                                <Calendar className="h-3.5 w-3.5" />
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Notes Section */}
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div className="flex items-center gap-2">
                    <StickyNote className="h-4 w-4 text-primary" />
                    <div>
                      <CardTitle>Notes</CardTitle>
                      <CardDescription>Interview notes and research for this role</CardDescription>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingNote(null);
                      setNoteModalOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Note</span>
                  </Button>
                </CardHeader>
                <CardContent>
                  {notesQuery.isError ? (
                    <ErrorState
                      message={
                        notesQuery.error instanceof ApiClientError
                          ? notesQuery.error.message
                          : 'Unable to load notes.'
                      }
                      onRetry={() => void notesQuery.refetch()}
                    />
                  ) : notesQuery.isLoading ? (
                    <TableSkeleton rows={2} />
                  ) : notes.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No notes added to this application yet.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {notes.map((note) => (
                        <div key={note.id} className="rounded-lg border p-3 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              {note.title ? (
                                <p className="text-sm font-semibold text-foreground">
                                  {note.title}
                                </p>
                              ) : null}
                              <p className="text-[11px] text-muted-foreground">
                                Updated {formatDateTime(note.updatedAt)}
                              </p>
                            </div>
                            <div className="flex gap-1">
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Edit note ${note.title ?? note.id}`}
                                onClick={() => {
                                  setEditingNote(note);
                                  setNoteModalOpen(true);
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Delete note ${note.title ?? note.id}`}
                                onClick={() => setDeletingNote(note)}
                              >
                                <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                              </Button>
                            </div>
                          </div>
                          <p className="mt-2 whitespace-pre-wrap text-foreground">
                            {note.content}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Right Column */}
            <div className="space-y-6">
              {/* Company Card */}
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-primary" />
                    <CardTitle>Company</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="text-xs space-y-2">
                  {app.company ? (
                    <>
                      <p className="text-sm font-semibold">{app.company.name}</p>
                      <p className="text-muted-foreground">
                        {app.company.industry ?? 'Industry not set'} ·{' '}
                        {app.company.location ?? 'Location not set'}
                      </p>
                      {app.company.website ? (
                        <a
                          href={app.company.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline"
                        >
                          <span>{app.company.website}</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}
                      <div>
                        <Link href="/companies" className="text-primary hover:underline">
                          Manage companies →
                        </Link>
                      </div>
                    </>
                  ) : (
                    <p className="text-muted-foreground">No company linked to this application.</p>
                  )}
                </CardContent>
              </Card>

              {/* Contacts Association Card */}
              <Card>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-primary" />
                      <CardTitle>Contacts</CardTitle>
                    </div>
                    <Link href="/contacts" className="text-xs text-primary hover:underline">
                      Directory
                    </Link>
                  </div>
                  <CardDescription>Recruiters and interviewers for this role</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {appContactsQuery.isError ? (
                    <ErrorState
                      message={
                        appContactsQuery.error instanceof ApiClientError
                          ? appContactsQuery.error.message
                          : 'Unable to load contacts.'
                      }
                      onRetry={() => void appContactsQuery.refetch()}
                    />
                  ) : appContactsQuery.isLoading ? (
                    <TableSkeleton rows={2} />
                  ) : linkedContacts.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No contacts linked to this application yet.
                    </p>
                  ) : (
                    <div className="divide-y">
                      {linkedContacts.map((assoc) => (
                        <div
                          key={assoc.contactId}
                          className="flex items-start justify-between gap-2 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground">
                              {assoc.contact.name}
                            </p>
                            <p className="text-muted-foreground">
                              {assoc.relationship ?? assoc.contact.roleTitle ?? 'Contact'}
                              {assoc.contact.company?.name
                                ? ` · ${assoc.contact.company.name}`
                                : ''}
                            </p>
                            {assoc.contact.email ? (
                              <p className="truncate text-primary">{assoc.contact.email}</p>
                            ) : null}
                          </div>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove contact ${assoc.contact.name}`}
                            disabled={unlinkContactMutation.isPending}
                            onClick={() => void handleUnlinkContact(assoc.contactId)}
                          >
                            <Unlink className="h-3.5 w-3.5 text-muted-foreground" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2 border-t pt-3">
                    <Select
                      aria-label="Select contact to link"
                      value={selectedContactId}
                      onChange={(e) => setSelectedContactId(e.target.value)}
                    >
                      <option value="">Link existing contact...</option>
                      {availableContacts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.company?.name ? ` (${c.company.name})` : ''}
                        </option>
                      ))}
                    </Select>
                    <Input
                      aria-label="Contact relationship"
                      placeholder="Relationship (e.g. Recruiter, Hiring Manager)"
                      value={contactRelationship}
                      onChange={(e) => setContactRelationship(e.target.value)}
                    />
                    <Button
                      size="sm"
                      className="w-full"
                      disabled={!selectedContactId || linkContactMutation.isPending}
                      onClick={() => void handleLinkContact()}
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>
                        {linkContactMutation.isPending ? 'Linking...' : 'Link Contact'}
                      </span>
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {/* Documents — Out of Step 6 Scope */}
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-muted-foreground" />
                    <CardTitle>Documents</CardTitle>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-muted-foreground">
                    Document upload/listing endpoints (<code>/api/v1/documents</code>) are not yet
                    implemented in the NestJS API.
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>

          <ApplicationFormDialog
            open={editOpen}
            onClose={() => setEditOpen(false)}
            application={app}
          />

          <TaskFormDialog
            open={taskModalOpen}
            onClose={() => setTaskModalOpen(false)}
            defaultApplicationId={app.id}
          />

          <NoteFormDialog
            open={noteModalOpen}
            onClose={() => {
              setNoteModalOpen(false);
              setEditingNote(null);
            }}
            note={editingNote}
            applicationId={app.id}
            companyId={app.companyId}
          />

          <ConfirmDialog
            open={deleteOpen}
            onClose={() => setDeleteOpen(false)}
            onConfirm={handleDelete}
            isLoading={deleteMutation.isPending}
            title="Delete Application"
            description={`Delete "${app.roleTitle}"? Linked tasks and pending reminder jobs will also be removed.`}
          />

          <ConfirmDialog
            open={Boolean(deletingNote)}
            onClose={() => setDeletingNote(null)}
            onConfirm={handleConfirmDeleteNote}
            isLoading={deleteNoteMutation.isPending}
            title="Delete Note"
            description={`Delete note "${deletingNote?.title ?? 'Untitled'}"?`}
          />
        </>
      )}
    </AppShell>
  );
}
