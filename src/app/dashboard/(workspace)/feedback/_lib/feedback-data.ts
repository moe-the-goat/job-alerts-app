import { createClient } from "@/lib/supabase/server";
import type {
  FeedbackType,
  JobResult,
  JobWithFeedback,
  RunSummary,
} from "./types";

export type { FeedbackType, JobResult, JobWithFeedback, RunSummary };

const RUN_HISTORY_LIMIT = 14;
const RUN_FIELDS = "id, status, started_at, approved, lower_ranked";

export async function loadRecentRuns(userId: string): Promise<RunSummary[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("runs")
    .select(RUN_FIELDS)
    .eq("user_id", userId)
    .order("started_at", { ascending: false })
    .limit(RUN_HISTORY_LIMIT)
    .returns<RunSummary[]>();
  if (error) throw new Error("Could not load run history.");
  return data ?? [];
}

/** Resolve a selection from the authenticated user’s recent runs. */
export function pickActiveRun(
  runs: RunSummary[],
  requestedId: number | null,
): RunSummary | null {
  if (runs.length === 0) return null;
  if (requestedId !== null) {
    const requested = runs.find((r) => r.id === requestedId);
    if (requested) return requested;
  }
  return runs[0];
}

const JOB_FIELDS =
  "id, run_id, title, company, location, job_url, " +
  "match_percentage, tech_fit, experience_fit, logistics_fit, ai_verdict, " +
  "description_excerpt, compensation, effort, suspicious, " +
  "pre_flagged_low_quality, pre_flagged_trusted, similarity, created_at, origin, ai_evaluated";

/** A verdict row as read here; the embedded job_results is only a join filter. */
interface FeedbackRow {
  job_result_id: number | null;
  feedback_type: FeedbackType;
}

export async function loadJobsForRun(
  userId: string,
  runId: number,
): Promise<JobWithFeedback[]> {
  const supabase = await createClient();

  const scopedFeedback = supabase
    .from("feedback")
    .select("job_result_id, feedback_type, job_results!inner(run_id)")
    .eq("user_id", userId)
    .eq("job_results.run_id", runId);

  const [jobsRes, feedbackRes] = await Promise.all([
    supabase
      .from("job_results")
      .select(JOB_FIELDS)
      .eq("user_id", userId)
      .eq("run_id", runId)
      .or("and(ai_evaluated.eq.true,is_valid.eq.true),and(ai_evaluated.eq.false,is_valid.is.null)")
      .order("match_percentage", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .returns<(JobResult & { ai_evaluated: boolean })[]>(),
    scopedFeedback.returns<FeedbackRow[]>(),
  ]);

  if (jobsRes.error || feedbackRes.error) {
    throw new Error("Could not load feedback for this run.");
  }
  const jobs = jobsRes.data ?? [];
  const feedbackRows = feedbackRes.data ?? [];

  // One verdict per job since migration 0016 — collapse to a single value.
  const feedbackByJob = new Map<number, FeedbackType>();
  for (const row of feedbackRows) {
    if (row.job_result_id == null) continue;
    feedbackByJob.set(row.job_result_id, row.feedback_type);
  }

  const approved = jobs.filter((job) => job.ai_evaluated);
  const leads = jobs.filter((job) => !job.ai_evaluated).sort((a, b) => a.id - b.id);
  return [...approved, ...leads].map(({ ai_evaluated, ...job }) => ({
    ...job,
    reviewLead: !ai_evaluated,
    feedback: feedbackByJob.get(job.id) ?? null,
  }));
}
