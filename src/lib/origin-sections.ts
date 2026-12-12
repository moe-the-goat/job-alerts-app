/**
 * Shared local/global sectioning for job lists. Used by the dashboard
 * results grid (client) and the tokenized email feedback page (server) —
 * a plain pure module so it can cross the server/client boundary freely.
 */
export interface OriginSection<T> {
  label: string;
  icon: "globe" | "pin" | null;
  jobs: T[];
}

/**
 * Splits results by worker-persisted origin. Until the worker writes the
 * `origin` column (task W1), rows have no origin and land in one section.
 */
export function groupByOrigin<T extends { origin?: "global" | "local" | null }>(
  jobs: T[],
): OriginSection<T>[] {
  const local = jobs.filter((j) => j.origin === "local");
  const global = jobs.filter((j) => j.origin === "global");
  const untagged = jobs.filter((j) => j.origin == null);
  if (local.length === 0 && global.length === 0) {
    return [{ label: "This run's picks", icon: null, jobs: untagged }];
  }
  const sections = [
    { label: "Local (Palestinian)", icon: "pin" as const, jobs: local },
    {
      label: "Global / Remote",
      icon: "globe" as const,
      jobs: [...global, ...untagged],
    },
  ];
  return sections.filter((s) => s.jobs.length > 0);
}

/** Keep review leads distinct on both the dashboard and email feedback page. */
export function groupResults<T extends { origin?: "local" | "global" | null }>(
  jobs: T[],
  isLead: (job: T) => boolean,
): OriginSection<T>[] {
  const sections = groupByOrigin(jobs.filter((job) => !isLead(job)))
    .filter((section) => section.jobs.length > 0);
  const leads = jobs.filter(isLead);
  if (leads.length) sections.push({ label: "Review leads", icon: null, jobs: leads });
  return sections;
}
