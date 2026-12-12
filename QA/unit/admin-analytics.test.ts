/**
 * Locks the aggregation logic of loadAdminAnalytics — the read-only admin
 * dashboard. The page itself is ADMIN_USER_ID-gated; this tests the math:
 *   - users: total / whitelisted / onboarded / stuck / pending / rejected
 *   - runs: today's status breakdown + per-user latest (dedup, newest wins)
 *   - feedback: totals, by-type, top blocked companies
 *   - emails resolved from auth.admin.listUsers, with user_id fallback
 *   - a failing section degrades to empty instead of throwing
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// Table -> canned rows. Each `from(table).select(...)` resolves to { data }.
let tables: Record<string, unknown[]>;
let failTable: string | null = null;
let listUsersResult: { data: { users: { id: string; email: string }[] } } | Error;

function makeQuery(table: string) {
  const result =
    failTable === table
      ? Promise.reject(new Error("boom"))
      : Promise.resolve({ data: tables[table] ?? [] });
  // Chainable: select() / order() / limit() all return the thenable.
  const chain: Record<string, unknown> = {
    select: () => chain,
    order: () => chain,
    limit: () => chain,
    range: () => chain,
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) =>
      result.then(res, rej),
  };
  return chain;
}

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => makeQuery(table),
    auth: {
      admin: {
        listUsers: async () => {
          if (listUsersResult instanceof Error) throw listUsersResult;
          return listUsersResult;
        },
      },
    },
  }),
}));

import { loadAdminAnalytics } from "@/app/admin/_lib/analytics";

const TODAY = new Date().toISOString();
// llm_usage_daily.day is the JERUSALEM budget day (what the worker writes and
// the loader now filters "today" against) — compute it the same way so this
// test is stable even when UTC and Jerusalem are on different calendar dates.
const TODAY_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jerusalem",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const OLD = "2020-01-01T00:00:00Z";
// Older worker builds stamped `day` as the UTC date of the Jerusalem-midnight
// instant — always the day BEFORE the local calendar date. The loader accepts
// that legacy value as "today" so pre-fix rows still surface. Compute it the
// same way: today (Jerusalem) minus one day.
const TODAY_LEGACY_DAY = (() => {
  const d = new Date(`${TODAY_DAY}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
})();

beforeEach(() => {
  failTable = null;
  listUsersResult = {
    data: {
      users: [
        { id: "u1", email: "ada@x.co" },
        { id: "u2", email: "bob@x.co" },
        { id: "u4", email: "dan@x.co" },
      ],
    },
  };
  tables = {
    profiles: [
      { user_id: "u1", cv_text: "my cv", is_whitelisted: true, created_at: OLD },
      { user_id: "u2", cv_text: "", is_whitelisted: true, created_at: OLD }, // stuck: whitelisted, no cv
      { user_id: "u3", cv_text: "cv", is_whitelisted: false, created_at: OLD }, // not whitelisted
      { user_id: "u4", cv_text: "dan cv", is_whitelisted: true, created_at: OLD }, // onboarded, zero-result
    ],
    search_queries: [
      { user_id: "u1", is_active: true },
      { user_id: "u3", is_active: true },
      { user_id: "u4", is_active: true },
    ],
    preferences: [
      { user_id: "u1", is_active: true, next_run_at: TODAY },
      { user_id: "u2", is_active: false, next_run_at: OLD }, // u2 is paused
      { user_id: "u4", is_active: true, next_run_at: TODAY }, // active, not overdue
    ],
    access_requests: [
      { email: "ada@x.co", first_name: "Ada", last_name: "L", status: "approved", created_at: OLD },
      { email: "new@x.co", first_name: "New", last_name: "P", status: "pending", created_at: TODAY },
      { email: "no@x.co", first_name: "No", last_name: "P", status: "rejected", created_at: OLD },
    ],
    runs: [
      { id: 1, user_id: "u1", status: "success", started_at: TODAY, ended_at: TODAY, scraped: 100, filtered: 40, ai_evaluated: 20, approved: 5, lower_ranked: 8, error: null, run_trigger: "scheduled", email_status: "failed", email_error: "SMTP 535 auth" },
      { id: 2, user_id: "u1", status: "failed", started_at: OLD, ended_at: OLD, scraped: 0, filtered: 0, ai_evaluated: 0, approved: 0, lower_ranked: 0, error: "old", run_trigger: "scheduled" },
      { id: 3, user_id: "u2", status: "failed", started_at: TODAY, ended_at: TODAY, scraped: 50, filtered: 10, ai_evaluated: 0, approved: 0, lower_ranked: 0, error: "smtp 535 authentication failed", run_trigger: "manual" },
      // A stalled run: still 'running', no ended_at, started long ago (OLD keeps
      // it out of "today" counts while still tripping the 90-min stall cutoff).
      { id: 4, user_id: "u2", status: "running", started_at: OLD, ended_at: null, scraped: 0, filtered: 0, ai_evaluated: 0, approved: 0, lower_ranked: 0, error: null, run_trigger: "scheduled" },
      // Another failure with the same SMTP signature → groups with run 3.
      { id: 5, user_id: "u1", status: "failed", started_at: OLD, ended_at: OLD, scraped: 0, filtered: 0, ai_evaluated: 0, approved: 0, lower_ranked: 0, error: "SMTP 535 password not accepted", run_trigger: "scheduled" },
      // u4's latest run saved review leads and sent an email.
      { id: 6, user_id: "u4", status: "success", started_at: TODAY, ended_at: TODAY, scraped: 80, filtered: 30, ai_evaluated: 15, approved: 0, lower_ranked: 4, error: null, run_trigger: "scheduled", email_status: "sent" },
    ],
    feedback: [
      { feedback_type: "applied", company: "Acme", submitted_at: TODAY },
      { feedback_type: "block_company", company: "SpamCo", submitted_at: TODAY },
      { feedback_type: "block_company", company: "SpamCo", submitted_at: OLD },
      { feedback_type: "not_relevant", company: "Beta", submitted_at: OLD },
    ],
    llm_usage_daily: [
      // u1 today: 10 Cerebras calls, 1 failed, 2000 tokens, peak 4/min.
      {
        user_id: "u1",
        provider: "Cerebras",
        model: "gpt-oss-120b",
        day: TODAY_DAY,
        requests: 10,
        requests_failed: 1,
        tokens: 2000,
        peak_rpm: 4,
      },
      // u2 today: 5 Cerebras calls (same model → aggregates with u1 per model).
      {
        user_id: "u2",
        provider: "Cerebras",
        model: "gpt-oss-120b",
        day: TODAY_DAY,
        requests: 5,
        requests_failed: 0,
        tokens: 500,
        peak_rpm: 2,
      },
      // u1 an old day: should appear in all-time but NOT today.
      {
        user_id: "u1",
        provider: "Groq",
        model: "llama-3.3-70b-versatile",
        day: "2020-01-01",
        requests: 7,
        requests_failed: 0,
        tokens: 0,
        peak_rpm: 1,
      },
      // Legacy off-by-one: a row written by an OLD worker build with the
      // previous-day stamp must still count as "today".
      {
        user_id: "u1",
        provider: "Gemini",
        model: "gemini-3.1-flash-lite",
        day: TODAY_LEGACY_DAY,
        requests: 3,
        requests_failed: 0,
        tokens: 900,
        peak_rpm: 1,
      },
    ],
  };
});

describe("loadAdminAnalytics — users", () => {
  it("counts total, whitelisted, onboarded, stuck, and request statuses", async () => {
    const a = await loadAdminAnalytics();
    expect(a.users.total).toBe(4);
    expect(a.users.whitelisted).toBe(3); // u1, u2, u4
    expect(a.users.onboarded).toBe(3); // u1, u3, u4 have cv + active search
    expect(a.users.stuck).toBe(1); // u2: whitelisted but no cv -> can't be scored
    expect(a.users.pendingRequests).toBe(1);
    expect(a.users.rejectedRequests).toBe(1);
  });

  it("surfaces recent signups newest-first", async () => {
    const a = await loadAdminAnalytics();
    expect(a.users.recentSignups[0].email).toBe("new@x.co"); // TODAY is newest
  });

  it("builds a directory of EVERY account, not just users with runs", async () => {
    const a = await loadAdminAnalytics();
    // 4 profiles (u1..u4) → 4 directory rows, including u3 which has no run.
    expect(a.users.directory).toHaveLength(4);
    const u3 = a.users.directory.find((d) => d.userId === "u3");
    expect(u3).toBeTruthy();
    expect(u3?.lastRunAt).toBeNull(); // u3 never ran
    // u1 ran and is onboarded; surfaced with its latest run + status.
    const u1 = a.users.directory.find((d) => d.userId === "u1");
    expect(u1?.onboarded).toBe(true);
    expect(u1?.lastRunStatus).toBe("success");
    // u2 is paused (preferences is_active=false) and has no CV → not onboarded.
    const u2 = a.users.directory.find((d) => d.userId === "u2");
    expect(u2?.isActive).toBe(false);
    expect(u2?.onboarded).toBe(false);
  });
});

describe("loadAdminAnalytics — runs", () => {
  it("breaks down today's runs and sums approved/scraped for today only", async () => {
    const a = await loadAdminAnalytics();
    expect(a.runs.today.total).toBe(3); // u1 success, u2 failed, u4 success
    expect(a.runs.today.success).toBe(2);
    expect(a.runs.today.failed).toBe(1);
    expect(a.runs.jobsApprovedToday).toBe(5); // 5 + 0 + 0
    expect(a.runs.scrapedToday).toBe(230); // 100 + 50 + 80
  });

  it("keeps only the latest run per user and resolves the email", async () => {
    const a = await loadAdminAnalytics();
    const u1 = a.runs.perUserLatest.find((r) => r.email === "ada@x.co");
    expect(u1?.status).toBe("success"); // newest of u1's two runs
    expect(a.runs.perUserLatest.filter((r) => r.email === "ada@x.co")).toHaveLength(1);
  });

  it("attaches per-user action state (userId, isActive, isWhitelisted)", async () => {
    const a = await loadAdminAnalytics();
    const u1 = a.runs.perUserLatest.find((r) => r.userId === "u1");
    const u2 = a.runs.perUserLatest.find((r) => r.userId === "u2");
    // u1: whitelisted profile + active prefs.
    expect(u1?.isWhitelisted).toBe(true);
    expect(u1?.isActive).toBe(true);
    // u2: whitelisted but paused (is_active=false in preferences).
    expect(u2?.isWhitelisted).toBe(true);
    expect(u2?.isActive).toBe(false);
  });
});

describe("loadAdminAnalytics — feedback", () => {
  it("totals, today count, by-type, and top blocked companies", async () => {
    const a = await loadAdminAnalytics();
    expect(a.feedback.total).toBe(4);
    expect(a.feedback.today).toBe(2);
    expect(a.feedback.byType["block_company"]).toBe(2);
    expect(a.feedback.topBlockedCompanies[0]).toEqual({ company: "SpamCo", count: 2 });
  });
});

describe("loadAdminAnalytics — LLM usage", () => {
  it("aggregates today's usage per model across users", async () => {
    const a = await loadAdminAnalytics();
    const cerebrasToday = a.llm.today.byModel.find((m) => m.model === "gpt-oss-120b");
    // u1 (10) + u2 (5) = 15 requests today; failures 1; tokens 2500; peak = max(4,2)=4.
    expect(cerebrasToday?.requests).toBe(15);
    expect(cerebrasToday?.requestsFailed).toBe(1);
    expect(cerebrasToday?.tokens).toBe(2500);
    expect(cerebrasToday?.peakRpm).toBe(4);
    // The old Groq row is NOT in today's range.
    expect(a.llm.today.byModel.find((m) => m.model.includes("llama"))).toBeUndefined();
  });

  it("breaks usage down per user and resolves emails", async () => {
    const a = await loadAdminAnalytics();
    const u1 = a.llm.today.byUser.find((u) => u.email === "ada@x.co");
    expect(u1?.requests).toBe(10);
  });

  it("all-time includes old rows that today excludes", async () => {
    const a = await loadAdminAnalytics();
    expect(a.llm.all.byModel.find((m) => m.model.includes("llama"))?.requests).toBe(7);
  });

  it("excludes yesterday from today even for legacy providers", async () => {
    // The stored day is the only evidence available.
    const a = await loadAdminAnalytics();
    const gem = a.llm.today.byModel.find((m) => m.model === "gemini-3.1-flash-lite");
    expect(gem).toBeUndefined();
    expect(a.llm.week.byModel.find((m) => m.model === "gemini-3.1-flash-lite")?.requests).toBe(3);
  });
});

describe("loadAdminAnalytics — resilience", () => {
  it("falls back to user_id when listUsers fails", async () => {
    listUsersResult = new Error("no admin api");
    const a = await loadAdminAnalytics();
    expect(a.runs.perUserLatest.some((r) => r.email === "u1")).toBe(true);
  });

  it("degrades a failing section to empty instead of throwing", async () => {
    failTable = "feedback";
    const a = await loadAdminAnalytics();
    expect(a.feedback.total).toBe(0); // feedback section empty
    expect(a.users.total).toBe(4); // other sections still populated
  });
});

describe("loadAdminAnalytics — health", () => {
  it("flags a stalled run (running, no ended_at, started long ago)", async () => {
    const a = await loadAdminAnalytics();
    expect(a.health.stalled).toHaveLength(1);
    expect(a.health.stalled[0].runId).toBe(4);
    expect(a.health.stalled[0].email).toBe("bob@x.co");
  });

  it("does NOT flag a fresh running run as stalled", async () => {
    // A run that just started must not trip the stall cutoff.
    tables.runs.push({
      id: 7,
      user_id: "u1",
      status: "running",
      started_at: new Date().toISOString(),
      ended_at: null,
      approved: 0,
      scraped: 0,
      error: null,
    });
    const a = await loadAdminAnalytics();
    expect(a.health.stalled.map((s) => s.runId)).not.toContain(7);
  });

  it("groups failures by a normalized signature", async () => {
    const a = await loadAdminAnalytics();
    const smtp = a.health.errorGroups.find((g) => g.signature === "Email / SMTP auth");
    // runs 3 ("smtp 535 ...") and 5 ("SMTP 535 ...") collapse into one group.
    expect(smtp).toMatchObject({ count: 2, current: 1 });
    expect(a.health.currentFailedUsers).toBe(1);
  });

  it("reports lead-only runs as results and keeps email delivery separate", async () => {
    const a = await loadAdminAnalytics();
    expect(a.health.zeroResultUsers.some((u) => u.userId === "u4")).toBe(false);
    expect(a.runs.perUserLatest.find((u) => u.userId === "u4")).toMatchObject({
      approved: 0,
      reviewLeads: 4,
      emailStatus: "sent",
    });
    expect(a.runs.reviewLeadsToday).toBe(12);
  });

  it("flags a successful run with zero approved matches and zero saved leads", async () => {
    const leadRun = tables.runs[5] as { lower_ranked: number };
    leadRun.lower_ranked = 0;
    const a = await loadAdminAnalytics();
    const dan = a.health.zeroResultUsers.find((u) => u.email === "dan@x.co");
    expect(dan).toBeTruthy();
    // u1's last run approved 5 → not zero-result.
    expect(a.health.zeroResultUsers.some((u) => u.email === "ada@x.co")).toBe(false);
  });

  it("flags an onboarded+active user who has never run as overdue", async () => {
    const a = await loadAdminAnalytics();
    // u3 is onboarded+active (cv + active search, no prefs row → active) and has
    // no runs at all.
    const never = a.health.overdueUsers.find((u) => u.userId === "u3");
    expect(never?.reason).toBe("never");
  });

  it("does NOT flag paused or not-onboarded users", async () => {
    const a = await loadAdminAnalytics();
    // u2 is paused (and has no cv) → never appears in zero-result/overdue.
    expect(a.health.zeroResultUsers.some((u) => u.email === "bob@x.co")).toBe(false);
    expect(a.health.overdueUsers.some((u) => u.email === "bob@x.co")).toBe(false);
  });

  it("flags the latest email send failures independently of run success", async () => {
    const a = await loadAdminAnalytics();
    // Run 1 (u1, today) succeeded but its email failed.
    expect(a.health.emailFailures).toHaveLength(1);
    expect(a.health.emailFailures[0].email).toBe("ada@x.co");
    expect(a.health.emailFailures[0].error).toBe("SMTP 535 auth");
  });
});

describe("loadAdminAnalytics — trends", () => {
  it("produces a dense 30-day axis, oldest → newest, ending today", async () => {
    const a = await loadAdminAnalytics();
    expect(a.trends.days).toHaveLength(30);
    // Each series is the same dense length as the axis (zero-filled gaps).
    expect(a.trends.runs).toHaveLength(30);
    expect(a.trends.signups).toHaveLength(30);
    expect(a.trends.feedback).toHaveLength(30);
    // Axis is sorted ascending and the last day is today's Jerusalem date.
    const sorted = [...a.trends.days].sort();
    expect(a.trends.days).toEqual(sorted);
    const todayJeru = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jerusalem",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    expect(a.trends.days[a.trends.days.length - 1]).toBe(todayJeru);
  });

  it("buckets today's runs into the last day with success/failed split", async () => {
    const a = await loadAdminAnalytics();
    const last = a.trends.runs[a.trends.runs.length - 1];
    // Today: runs 1 (success), 3 (failed), 6 (success).
    expect(last.total).toBe(3);
    expect(last.success).toBe(2);
    expect(last.failed).toBe(1);
  });

  it("sums the pipeline funnel across the window", async () => {
    const a = await loadAdminAnalytics();
    const f = a.trends.funnel;
    // Only today's runs (1,3,6) are in-window; OLD runs are excluded.
    expect(f.scraped).toBe(230); // 100 + 50 + 80
    expect(f.filtered).toBe(80); // 40 + 10 + 30
    expect(f.aiEvaluated).toBe(35); // 20 + 0 + 15
    expect(f.approved).toBe(5); // 5 + 0 + 0
    expect(f.lowerRanked).toBe(12); // 8 + 0 + 4
  });

  it("counts the scheduled vs manual run mix", async () => {
    const a = await loadAdminAnalytics();
    // Today: run 3 is manual; runs 1 and 6 are scheduled.
    expect(a.trends.runMix.manual).toBe(1);
    expect(a.trends.runMix.scheduled).toBe(2);
  });

  it("buckets signups and feedback into the trend window", async () => {
    const a = await loadAdminAnalytics();
    const lastSignup = a.trends.signups[a.trends.signups.length - 1];
    // The TODAY access request is "pending" → counted in requests, not approved.
    expect(lastSignup.requests).toBe(1);
    expect(lastSignup.approved).toBe(0);
    const lastFeedback = a.trends.feedback[a.trends.feedback.length - 1];
    // TODAY feedback: 1 applied + 1 block_company.
    expect(lastFeedback.applied).toBe(1);
    expect(lastFeedback.blocked).toBe(1);
  });

  it("buckets LLM usage per day (today's rows land on the last day)", async () => {
    const a = await loadAdminAnalytics();
    const lastLlm = a.trends.llm[a.trends.llm.length - 1];
    // Cerebras today: u1 10 + u2 5 = 15 requests, 2500 tokens. (Legacy-day Gemini
    // and the old Groq row fall on different days.)
    expect(lastLlm.requests).toBeGreaterThanOrEqual(15);
  });
});

it("does not call every user overdue if run history is unavailable", async () => {
  failTable = "runs";
  const { health } = await loadAdminAnalytics();
  expect(health.overdueUsers).toEqual([]);
  expect(health.incomplete).toBe(true);
});

it("does not call a new user overdue before the first scheduled run", async () => {
  tables.preferences.push({ user_id: "u3", is_active: true, next_run_at: new Date(Date.now() + 86400000).toISOString() });
  const { health } = await loadAdminAnalytics();
  expect(health.overdueUsers.some((u) => u.userId === "u3")).toBe(false);
});

it("adds shared batches once and keeps providers with identical model names distinct", async () => {
  const base = tables.llm_usage_daily[0] as Record<string, unknown>;
  tables.ai_usage_batches = [{ ...base, user_id: null, provider: "Shared", requests: 2 }, base];
  const { llm } = await loadAdminAnalytics();
  expect(llm.today.byModel.find(m => m.provider === "Shared")?.requests).toBe(2);
  expect(llm.today.byModel.find(m => m.provider === "Cerebras")?.requests).toBe(15);
});

it("distinguishes an unavailable ledger from zero calls", async () => {
  failTable = "llm_usage_daily";
  expect((await loadAdminAnalytics()).llm.missing).toBe(true);
});
