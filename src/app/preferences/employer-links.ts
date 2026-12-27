import type { SearchRow } from "./types";

const hosts = {
  greenhouse: "job-boards.greenhouse.io",
  lever: "jobs.lever.co",
  ashby: "jobs.ashbyhq.com",
};

export function boardUrl(key: string) {
  const [vendor, token] = key.split(":");
  return "https://" + hosts[vendor as keyof typeof hosts] + "/" + token;
}

export function boardKeys(text: string): string[] | null {
  if (text.length > 8192) return null;
  const keys = new Set<string>();
  for (const line of text.split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
    if (!/^https:\/\//i.test(line) || /[\\\s]|\/\.\.?\//.test(line)) return null;
    let link: URL;
    try { link = new URL(line); } catch { return null; }
    if (link.username || link.password || link.port) return null;
    const host = link.hostname;
    const vendor = Object.entries(hosts).find(([, h]) => host === h)?.[0] ??
      (["boards.greenhouse.io", "job-boards.eu.greenhouse.io"].includes(host) ? "greenhouse" : null);
    const [, tenant, ...tail] = link.pathname.replace(/\/$/, "").split("/");
    if (!vendor || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}$/.test(tenant) || tenant.includes("..")) return null;
    if (tail.length && !(vendor === "greenhouse" ? /^jobs\/\d+$/
      : /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\/apply|\/application)?$/i)
      .test(tail.join("/"))) return null;
    keys.add(vendor + ":" + tenant);
  }
  return keys.size <= 3 ? [...keys] : null;
}

// Only the member's click sends these public search fields to LinkedIn.
export function linkedinSearch(row: Pick<SearchRow, "search_term" | "location" | "is_remote" | "job_type" | "hours_old">) {
  const params = new URLSearchParams({ keywords: row.search_term, location: row.location });
  if (row.is_remote) params.set("f_WT", "2");
  if (row.job_type) params.set("f_JT", { fulltime: "F", parttime: "P", contract: "C", internship: "I" }[row.job_type]);
  if (row.hours_old > 0) params.set("f_TPR", "r" + row.hours_old * 3600);
  return "https://www.linkedin.com/jobs/search/?" + params.toString();
}
