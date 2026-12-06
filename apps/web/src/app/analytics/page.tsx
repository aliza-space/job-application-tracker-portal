'use client';

import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import {
  APPLICATION_STAGES,
  ApplicationStageType,
} from '@tracker/shared';
import { Info } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell } from '@/components/layout/app-shell';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { TableSkeleton } from '@/components/ui/skeleton';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import { applicationKeys, useApplications } from '@/lib/hooks/use-applications';
import { Application } from '@/lib/types';
import { STAGE_LABELS } from '@/lib/utils';

const FUNNEL_STAGES: readonly ApplicationStageType[] = [
  'SAVED',
  'APPLIED',
  'OA',
  'SCREEN',
  'TECH',
  'HM',
  'OFFER',
  'ACCEPTED',
];

const RESPONSE_STAGES = new Set<ApplicationStageType>([
  'OA',
  'SCREEN',
  'TECH',
  'HM',
  'OFFER',
  'ACCEPTED',
  'REJECT',
]);

const INTERVIEW_STAGES = new Set<ApplicationStageType>(['SCREEN', 'TECH', 'HM']);
const OFFER_STAGES = new Set<ApplicationStageType>(['OFFER', 'ACCEPTED']);

export default function AnalyticsPage() {
  const appsQuery = useApplications({ page: 1, limit: 100 });
  const apps = appsQuery.data?.items ?? [];
  const totalCount = appsQuery.data?.meta.total ?? 0;

  // Fetch per-application StageHistory so funnel metrics use real historical transitions.
  const detailQueries = useQueries({
    queries: apps.map((app) => ({
      queryKey: applicationKeys.detail(app.id),
      queryFn: () => apiRequest<Application>(`/applications/${app.id}`),
      staleTime: 60_000,
    })),
  });

  const detailsLoading = detailQueries.some((q) => q.isLoading);
  const detailedApps = detailQueries
    .map((q) => q.data)
    .filter((item): item is Application => Boolean(item));

  const metrics = useMemo(() => {
    const sourceApps = detailedApps.length > 0 ? detailedApps : apps;

    const reachedByApp = sourceApps.map((app) => {
      const stages = new Set<ApplicationStageType>([app.stage]);
      for (const entry of app.stageHistory ?? []) {
        stages.add(entry.toStage);
        if (entry.fromStage) stages.add(entry.fromStage);
      }
      return stages;
    });

    const funnelData = FUNNEL_STAGES.map((stage) => ({
      stage,
      label: STAGE_LABELS[stage],
      count: reachedByApp.filter((set) => set.has(stage)).length,
    }));

    const currentStageData = APPLICATION_STAGES.map((stage) => ({
      stage,
      label: STAGE_LABELS[stage],
      count: apps.filter((a) => a.stage === stage).length,
    }));

    const appliedSet = reachedByApp.filter((set) => set.has('APPLIED'));
    const appliedBase = appliedSet.length;

    const responded = appliedSet.filter((set) =>
      Array.from(set).some((s) => RESPONSE_STAGES.has(s)),
    ).length;
    const interviewed = appliedSet.filter((set) =>
      Array.from(set).some((s) => INTERVIEW_STAGES.has(s)),
    ).length;
    const offered = appliedSet.filter((set) =>
      Array.from(set).some((s) => OFFER_STAGES.has(s)),
    ).length;

    const responseRate = appliedBase > 0 ? Math.round((responded / appliedBase) * 100) : 0;
    const interviewRate = appliedBase > 0 ? Math.round((interviewed / appliedBase) * 100) : 0;
    const offerRate = appliedBase > 0 ? Math.round((offered / appliedBase) * 100) : 0;

    const monthCounts = new Map<string, number>();
    for (const app of apps) {
      const dateStr = app.appliedAt ?? app.createdAt;
      const d = new Date(dateStr);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
      monthCounts.set(key, (monthCounts.get(key) ?? 0) + 1);
    }

    const overTimeData = Array.from(monthCounts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, count]) => ({ month, count }));

    return {
      funnelData,
      currentStageData,
      overTimeData,
      appliedBase,
      responseRate,
      interviewRate,
      offerRate,
      hasHistoricalData: detailedApps.length > 0,
    };
  }, [apps, detailedApps]);

  return (
    <AppShell>
      <PageHeader
        title="Analytics"
        description="Conversion funnel and pipeline velocity computed from real StageHistory records."
        breadcrumbs={[{ label: 'Dashboard', href: '/dashboard' }, { label: 'Analytics' }]}
      />

      <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/50 dark:text-blue-200">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Metrics are computed from live fetched applications and their{' '}
          <code>StageHistory</code> records ({apps.length} of {totalCount} applications). A
          dedicated backend <code>GET /api/v1/analytics</code> reporting endpoint is not yet
          implemented for server-side aggregation beyond 100 records.
        </span>
      </div>

      {appsQuery.isError ? (
        <ErrorState
          message={
            appsQuery.error instanceof ApiClientError
              ? appsQuery.error.message
              : 'Failed to load analytics data.'
          }
          onRetry={() => void appsQuery.refetch()}
        />
      ) : appsQuery.isLoading || detailsLoading ? (
        <Card>
          <TableSkeleton rows={6} />
        </Card>
      ) : apps.length === 0 ? (
        <EmptyState
          title="No analytics data yet"
          description="Create applications and transition them across stages to populate your conversion funnel."
        />
      ) : (
        <div className="space-y-6">
          {/* Conversion Rates */}
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Response Rate (of {metrics.appliedBase} applied)</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{metrics.responseRate}%</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Interview Conversion Rate</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{metrics.interviewRate}%</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Offer Conversion Rate</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-3xl font-bold">{metrics.offerRate}%</p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Historical Application Funnel */}
            <Card>
              <CardHeader>
                <CardTitle>Historical Stage Funnel</CardTitle>
                <CardDescription>
                  Unique applications reaching each stage via StageHistory
                </CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.funnelData} margin={{ top: 8, right: 12, left: -12, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} angle={-25} textAnchor="end" />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Applications" fill="#6366f1" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* Current Stage Breakdown */}
            <Card>
              <CardHeader>
                <CardTitle>Applications by Current Stage</CardTitle>
                <CardDescription>Active distribution across all 10 pipeline stages</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={metrics.currentStageData} margin={{ top: 8, right: 12, left: -12, bottom: 24 }}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={0} angle={-25} textAnchor="end" />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Current" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Applications Over Time */}
          <Card>
            <CardHeader>
              <CardTitle>Applications Over Time</CardTitle>
              <CardDescription>Monthly application volume (by applied date or created date)</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={metrics.overTimeData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="count"
                    name="Applications"
                    stroke="#6366f1"
                    fill="#6366f1"
                    fillOpacity={0.2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}
    </AppShell>
  );
}
