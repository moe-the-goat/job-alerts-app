import { expect, it, vi } from "vitest";
import { loadJobsForRun } from "@/app/dashboard/(workspace)/feedback/_lib/feedback-data";

const { from } = vi.hoisted(() => ({ from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from }) }));

it("uses normal results, scores and feedback for a learned posting", async () => {
  const eq = vi.fn().mockReturnThis();
  from.mockImplementation((table: string) => ({
    select: vi.fn().mockReturnThis(), eq, or: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    returns: async () => ({ data: table === "feedback"
      ? [{ job_result_id: 11, feedback_type: "applied" }]
      : [{ id: 11, ai_evaluated: true, match_percentage: 92, title: "Firmware Engineer" },
         { id: 12, ai_evaluated: false, title: "Test Engineer" }] }),
  }));
  const jobs = await loadJobsForRun("owner", 42);
  expect(jobs).toHaveLength(2);
  expect(jobs[0]).toMatchObject({ id: 11, match_percentage: 92, reviewLead: false, feedback: "applied" });
  expect(jobs[1].reviewLead).toBe(true);
  expect(eq).toHaveBeenCalledWith("user_id", "owner");
  expect(eq).toHaveBeenCalledWith("run_id", 42);
  expect(eq).toHaveBeenCalledWith("job_results.run_id", 42);
});
