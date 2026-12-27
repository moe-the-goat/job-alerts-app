import type { Metadata } from "next";
import { AlertCircle, Inbox } from "lucide-react";
import { loadDashboardState } from "../../_lib/dashboard-state";
import { ResultsGrid } from "./_components/results-grid";
import { RunPicker } from "./_components/run-picker";
import { DiscoveryLeads } from "./_components/discovery-leads";
import {
  loadJobsForRun,
  loadRecentRuns,
  pickActiveRun,
} from "./_lib/feedback-data";
import type { RunSummary } from "./_lib/types";

export const metadata: Metadata = {
  title: "Shortlist · Dashboard",
};

interface FeedbackPageProps {
  searchParams: Promise<{ run?: string }>;
}

export default async function FeedbackTab({ searchParams }: FeedbackPageProps) {
  const state = await loadDashboardState();
  const params = await searchParams;
  const requestedId = parseRunId(params.run);

  const runs = await loadRecentRuns(state.user.id);
  const activeRun = pickActiveRun(runs, requestedId);

  if (!activeRun) {
    return <EmptyState frequencyHours={state.frequencyHours} />;
  }

  if (activeRun.status === "failed") {
    return (
      <FailedState
        runs={runs}
        activeRun={activeRun}
      />
    );
  }

  if (activeRun.status === "running") {
    return (
      <RunningState
        runs={runs}
        activeRun={activeRun}
      />
    );
  }

  const jobs = await loadJobsForRun(state.user.id, activeRun.id);
  if (jobs.length === 0) {
    return <div className="space-y-5">
      <EmptyRunState runs={runs} activeRun={activeRun} />
      <DiscoveryLeads runId={activeRun.id} />
    </div>;
  }
  const reviewCount = jobs.filter((job) => job.reviewLead).length;

  return (
    <div className="space-y-5">
      <FeedbackHeader
        runs={runs}
        activeRun={activeRun}
        approved={jobs.length - reviewCount}
        reviewCount={reviewCount}
      />
      {(activeRun.approved !== jobs.length - reviewCount || activeRun.lower_ranked !== reviewCount) && (
        <p role="status" className="text-sm text-[var(--text-secondary)]">
          This run recorded {activeRun.approved} approved and {activeRun.lower_ranked} review leads.
          Only {jobs.length} saved results are available now.
        </p>
      )}
      <ResultsGrid key={activeRun.id} jobs={jobs} />
      <DiscoveryLeads runId={activeRun.id} />
    </div>
  );
}

function FeedbackHeader({
  runs,
  activeRun,
  approved,
  reviewCount,
}: {
  runs: RunSummary[];
  activeRun: RunSummary;
  approved: number;
  reviewCount: number;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-3">
      <div>
        <h2 className="text-[20px] font-semibold tracking-tight text-[var(--text-primary)]">
          Job shortlist
        </h2>
        <p className="mt-0.5 text-[12.5px] text-[var(--text-tertiary)]">
          {approved} approved · {reviewCount} review {reviewCount === 1 ? "lead" : "leads"}
        </p>
      </div>
      <RunPicker runs={runs} activeRunId={activeRun.id} />
    </div>
  );
}

function EmptyState({ frequencyHours }: { frequencyHours: number | null }) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--border-muted)] bg-[var(--bg-elevated)]/30 px-6 py-16 text-center">
      <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--bg-overlay)] text-[var(--accent-400)] ring-1 ring-inset ring-[var(--border-muted)]">
        <Inbox className="h-5 w-5" />
      </div>
      <h2 className="mt-4 text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
        Waiting for your first run
      </h2>
      <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
        We&apos;re {cadenceLabel(frequencyHours)}. Saved jobs appear here. Your email minimum may filter some of them out.
      </p>
    </div>
  );
}

function EmptyRunState({
  runs,
  activeRun,
}: {
  runs: RunSummary[];
  activeRun: RunSummary;
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
          {activeRun.approved + activeRun.lower_ranked > 0 ? "Saved results unavailable" : "No results this run"}
        </h2>
        <RunPicker runs={runs} activeRunId={activeRun.id} />
      </div>
      <div className="rounded-xl border border-dashed border-[var(--border-muted)] bg-[var(--bg-elevated)]/30 px-6 py-10 text-center">
        <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
          {activeRun.approved + activeRun.lower_ranked > 0 ? (
            <>The run recorded {activeRun.approved} approved and {activeRun.lower_ranked} review leads,
            but the individual postings are unavailable. Older listings may have expired.</>
          ) : (
            <>
              This run saved no approved matches or review leads. Try a previous run or adjust your{" "}
              <a href="/preferences" className="text-[var(--accent-400)] underline-offset-4 hover:underline">
                search preferences
              </a>.
            </>
          )}
        </p>
      </div>
    </div>
  );
}

function FailedState({
  runs,
  activeRun,
}: {
  runs: RunSummary[];
  activeRun: RunSummary;
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
          Run failed
        </h2>
        <RunPicker runs={runs} activeRunId={activeRun.id} />
      </div>
      <div className="rounded-xl border border-[var(--danger-400)]/30 bg-[var(--danger-400)]/5 px-6 py-6">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger-400)]" />
          <div>
            <p className="text-[13px] leading-relaxed text-[var(--text-primary)]">
              We hit an error before we could deliver. The next scheduled run
              will try again — you don&apos;t need to do anything.
            </p>
            <p className="mt-1.5 text-[12px] text-[var(--text-tertiary)]">
              If failures keep happening, check your{" "}
              <a
                href="/preferences"
                className="text-[var(--accent-400)] underline-offset-4 hover:underline"
              >
                Preferences
              </a>{" "}
              for an obvious problem like a typo&apos;d location.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function RunningState({
  runs,
  activeRun,
}: {
  runs: RunSummary[];
  activeRun: RunSummary;
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
          Run in progress
        </h2>
        <RunPicker runs={runs} activeRunId={activeRun.id} />
      </div>
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/30 px-6 py-10 text-center text-sm text-[var(--text-secondary)]">
        Results will appear here when processing finishes. This page refreshes automatically.
      </div>
    </div>
  );
}

function parseRunId(raw: string | undefined): number | null {
  if (!raw) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function cadenceLabel(hours: number | null): string {
  switch (hours) {
    case 1:
      return "scoring jobs every hour (debug)";
    case 24:
      return "scoring jobs daily";
    case 48:
      return "scoring jobs every two days";
    case 168:
      return "scoring jobs once a week";
    default:
      return "scoring jobs on your schedule";
  }
}
