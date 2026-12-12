import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatsStrip } from "@/app/dashboard/(workspace)/_components/stats-strip";
import { loadRecentRuns } from "@/app/dashboard/(workspace)/feedback/_lib/feedback-data";

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({
    from() { return this; }, select() { return this; }, eq() { return this; },
    order() { return this; }, limit() { return this; },
    returns: () => ({ data: null, error: { message: "offline" } }),
  }),
}));

it("does not turn a failed history read into a first run", async () => {
  await expect(loadRecentRuns("user")).rejects.toThrow(/history/i);
});

it("separates delivery from zero approvals and seven leads", () => {
  const run = {
    id: 1, status: "success" as const, started_at: "2026-12-12T11:55:00Z",
    ended_at: "2026-12-12T12:18:00Z", scraped: 661, filtered: 255,
    ai_evaluated: 26, approved: 0, lower_ranked: 7, email_status: "sent" as const,
  };
  const view = render(<StatsStrip lastRun={run} />);
  expect(screen.getByText(/Email sent/)).toBeInTheDocument();
  expect(screen.getByText("Review leads")).toBeInTheDocument();
  view.rerender(<StatsStrip lastRun={{ ...run, email_status: "failed" }} />);
  expect(screen.getByText(/Email failed/)).toBeInTheDocument();
});
