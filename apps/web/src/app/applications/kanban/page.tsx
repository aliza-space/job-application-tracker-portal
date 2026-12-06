'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ALLOWED_STAGE_TRANSITIONS,
  APPLICATION_STAGES,
  ApplicationStageType,
} from '@tracker/shared';
import { ArrowRight, List } from 'lucide-react';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/layout/page-header';
import { OutcomeBadge, StageBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { Select } from '@/components/ui/select';
import { TableSkeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { ApiClientError } from '@/lib/api-client';
import {
  useApplications,
  useUpdateApplicationStage,
} from '@/lib/hooks/use-applications';
import { STAGE_LABELS } from '@/lib/utils';

export default function ApplicationsKanbanPage() {
  const { toast } = useToast();
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const appsQuery = useApplications({ page: 1, limit: 100 });
  const stageMutation = useUpdateApplicationStage();

  const apps = appsQuery.data?.items ?? [];

  const handleStageChange = async (
    applicationId: string,
    nextStage: ApplicationStageType,
  ) => {
    setUpdatingId(applicationId);
    try {
      await stageMutation.mutateAsync({
        id: applicationId,
        payload: { stage: nextStage },
      });
      toast({
        title: 'Stage updated',
        description: `Moved application to ${STAGE_LABELS[nextStage]}.`,
        variant: 'success',
      });
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : 'Unable to transition stage.';
      toast({ title: 'Transition blocked', description: msg, variant: 'error' });
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <AppShell>
      <PageHeader
        title="Kanban Pipeline"
        description="Transition applications across stages using validated pipeline rules."
        breadcrumbs={[
          { label: 'Dashboard', href: '/dashboard' },
          { label: 'Applications', href: '/applications' },
          { label: 'Kanban' },
        ]}
        actions={
          <Link href="/applications">
            <Button variant="outline" size="sm">
              <List className="h-4 w-4" />
              <span>Table View</span>
            </Button>
          </Link>
        }
      />

      {appsQuery.isError ? (
        <ErrorState
          message={
            appsQuery.error instanceof ApiClientError
              ? appsQuery.error.message
              : 'Failed to load pipeline board.'
          }
          onRetry={() => void appsQuery.refetch()}
        />
      ) : appsQuery.isLoading ? (
        <Card>
          <TableSkeleton rows={6} />
        </Card>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {APPLICATION_STAGES.map((stage) => {
            const stageApps = apps.filter((a) => a.stage === stage);

            return (
              <section
                key={stage}
                aria-label={`${STAGE_LABELS[stage]} column`}
                className="flex w-72 shrink-0 flex-col rounded-xl border bg-muted/40 p-3"
              >
                <div className="mb-3 flex items-center justify-between">
                  <StageBadge stage={stage} />
                  <span className="rounded-full bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground">
                    {stageApps.length}
                  </span>
                </div>

                <div className="space-y-3">
                  {stageApps.length === 0 ? (
                    <div className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">
                      No applications
                    </div>
                  ) : (
                    stageApps.map((app) => {
                      const allowedNext = ALLOWED_STAGE_TRANSITIONS[app.stage] ?? [];
                      return (
                        <Card key={app.id} className="p-3.5 shadow-sm">
                          <Link
                            href={`/applications/${app.id}`}
                            className="block text-sm font-semibold hover:text-primary hover:underline"
                          >
                            {app.roleTitle}
                          </Link>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {app.company?.name ?? 'No company linked'}
                            {app.location ? ` · ${app.location}` : ''}
                          </p>

                          <div className="mt-2.5 flex items-center justify-between gap-2">
                            <OutcomeBadge outcome={app.outcome} />
                          </div>

                          <div className="mt-3 border-t pt-2.5">
                            {allowedNext.length > 0 ? (
                              <div className="flex items-center gap-1.5">
                                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                <Select
                                  aria-label={`Move ${app.roleTitle} to stage`}
                                  value=""
                                  disabled={updatingId === app.id}
                                  onChange={(e) => {
                                    const next = e.target.value as ApplicationStageType;
                                    if (next) {
                                      void handleStageChange(app.id, next);
                                    }
                                  }}
                                  className="h-8 text-xs"
                                >
                                  <option value="">Move to stage...</option>
                                  {allowedNext.map((target) => (
                                    <option key={target} value={target}>
                                      {STAGE_LABELS[target]}
                                    </option>
                                  ))}
                                </Select>
                              </div>
                            ) : (
                              <p className="text-[11px] text-muted-foreground">
                                Terminal stage — no further transitions
                              </p>
                            )}
                          </div>
                        </Card>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
