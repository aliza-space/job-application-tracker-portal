'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Briefcase, CheckCircle2, Kanban, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/lib/auth-context';

export default function HomePage() {
  const router = useRouter();
  const { isAuthenticated, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace('/dashboard');
    }
  }, [isLoading, isAuthenticated, router]);

  return (
    <main className="flex min-h-screen flex-col justify-center bg-background px-6 py-16">
      <div className="mx-auto w-full max-w-4xl">
        <div className="rounded-2xl border bg-card p-8 shadow-sm sm:p-12">
          <div className="inline-flex items-center gap-2 rounded-full border bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
            <Briefcase className="h-3.5 w-3.5 text-primary" />
            <span>Job Application Tracker Portal</span>
          </div>

          <h1 className="mt-4 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Manage every job application, stage, and follow-up in one place.
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-muted-foreground sm:text-base">
            Track applications from saved opportunities to offers, organize companies and tasks,
            and export calendar reminders synced with the NestJS + PostgreSQL backend.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/login">
              <Button size="lg">
                <span>Sign in</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link href="/register">
              <Button variant="outline" size="lg">
                Create account
              </Button>
            </Link>
          </div>

          <div className="mt-10 grid gap-4 border-t pt-8 sm:grid-cols-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Kanban className="h-4 w-4 text-primary" />
                <span>Pipeline & Stage History</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Enforced stage transitions with immutable StageHistory tracking.
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                <span>Tasks & .ics Reminders</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Due-date tracking with BullMQ reminders and UTC calendar downloads.
              </p>
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <span>Authenticated Isolation</span>
              </div>
              <p className="text-xs text-muted-foreground">
                JWT-protected REST endpoints scoped strictly to your account.
              </p>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
