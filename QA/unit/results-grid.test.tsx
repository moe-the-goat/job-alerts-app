import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WorkspaceProvider } from "@/components/workspace/workspace-context";
import {
  groupByOrigin,
  ResultsGrid,
} from "@/app/dashboard/(workspace)/feedback/_components/results-grid";
import type { JobWithFeedback } from "@/app/dashboard/(workspace)/feedback/_lib/types";

// The mock router must be a STABLE singleton, exactly like the real
// next/navigation useRouter. A fresh object per render cascades through
// sendFeedback → adapter registration → provider state → re-render and
// loops forever.
const refresh = vi.fn();
const stableRouter = { push: vi.fn(), refresh };
vi.mock("next/navigation", () => ({
  useRouter: () => stableRouter,
}));

function job(overrides: Partial<JobWithFeedback> = {}): JobWithFeedback {
  return {
    id: 1,
    run_id: 10,
    title: "Frontend Engineer",
    company: "Acme",
    location: "Remote",
    job_url: "https://example.com/job/1",
    match_percentage: 91,
    tech_fit: 90,
    experience_fit: 85,
    logistics_fit: 95,
    ai_verdict: "Strong React overlap with the CV.",
    description_excerpt: "We are hiring a frontend engineer…",
    compensation: null,
    effort: "low",
    suspicious: false,
    pre_flagged_low_quality: false,
    pre_flagged_trusted: false,
    similarity: 0.91,
    created_at: "2026-06-12T06:00:00Z",
    feedback: null,
    ...overrides,
  };
}

function renderGrid(jobs: JobWithFeedback[]) {
  return render(
    <WorkspaceProvider>
      <ResultsGrid jobs={jobs} />
    </WorkspaceProvider>,
  );
}

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ ok: true, id: 99 }), { status: 200 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  refresh.mockClear();
});

describe("groupByOrigin", () => {
  it("returns a single untitled-origin section before W1 data exists", () => {
    const sections = groupByOrigin([job({ id: 1 }), job({ id: 2 })]);
    expect(sections).toHaveLength(1);
    expect(sections[0].jobs).toHaveLength(2);
  });

  it("splits local and global once origin is persisted", () => {
    const sections = groupByOrigin([
      job({ id: 1, origin: "global" }),
      job({ id: 2, origin: "local" }),
      job({ id: 3, origin: "local" }),
    ]);
    expect(sections.map((s) => s.label)).toEqual([
      "Local (Palestinian)",
      "Global / Remote",
    ]);
    expect(sections[0].jobs).toHaveLength(2);
    expect(sections[1].jobs).toHaveLength(1);
  });

  it("keeps untagged rows with the global section when a split exists", () => {
    const sections = groupByOrigin([
      job({ id: 1, origin: "local" }),
      job({ id: 2 }), // pre-W1 row
    ]);
    const global = sections.find((s) => s.label === "Global / Remote");
    expect(global?.jobs).toHaveLength(1);
  });
});

describe("<ResultsGrid />", () => {
  it("renders one row per job with title and company", () => {
    renderGrid([job(), job({ id: 2, title: "Data Engineer", company: "Beta" })]);
    expect(screen.getByText("Frontend Engineer")).toBeInTheDocument();
    expect(screen.getByText("Data Engineer")).toBeInTheDocument();
    expect(screen.getByText("Acme")).toBeInTheDocument();
  });

  it("shows an actionable lead with its posting, evidence, and specific feedback", async () => {
    renderGrid([job({ reviewLead: true, ai_verdict: "Hiring area needs confirmation.\nCheck the degree requirement." })]);
    expect(screen.getByRole("heading", { name: "Review leads" })).toBeInTheDocument();
    expect(screen.queryByText("This run\u0027s picks")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Frontend Engineer"));
    expect(screen.getByRole("link", { name: /Open job posting/ })).toHaveAttribute("href", "https://example.com/job/1");
    expect(screen.getByText(/Check the degree requirement/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Degree requirement" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/feedback", expect.objectContaining({
      body: JSON.stringify({ job_result_id: 1, feedback_type: "not_relevant", note: "Degree requirement" }),
    })));
  });

  it("expands a row in place on click, revealing the AI verdict", () => {
    renderGrid([job()]);
    expect(screen.queryByTestId("row-detail-1")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText("Frontend Engineer"));
    const detail = screen.getByTestId("row-detail-1");
    expect(detail).toHaveTextContent("Strong React overlap with the CV.");
    expect(detail).toHaveTextContent("We are hiring a frontend engineer…");
    // Second click collapses.
    fireEvent.click(screen.getByText("Frontend Engineer"));
    expect(screen.queryByTestId("row-detail-1")).not.toBeInTheDocument();
  });

  it("moves focus with J and posts feedback with A", async () => {
    renderGrid([job(), job({ id: 2, title: "Data Engineer" })]);
    fireEvent.keyDown(window, { key: "j" });
    fireEvent.keyDown(window, { key: "a" });
    expect(fetch).toHaveBeenCalledWith(
      "/api/feedback",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          job_result_id: 1,
          feedback_type: "applied",
          note: null,
        }),
      }),
    );
    // Optimistic chip lands without waiting for the server.
    expect(await screen.findByText("applied")).toBeInTheDocument();
  });

  it("replaces the verdict when a different reaction is tapped (one per job)", async () => {
    renderGrid([job()]);
    fireEvent.click(screen.getByText("Frontend Engineer")); // expand

    // First reaction: applied.
    fireEvent.click(screen.getByRole("button", { name: "Mark Applied" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenLastCalledWith(
        "/api/feedback",
        expect.objectContaining({
          body: JSON.stringify({
            job_result_id: 1,
            feedback_type: "applied",
            note: null,
          }),
        }),
      ),
    );

    // Switch to "Not for me" — the API is hit again with the new verdict, and
    // the previously-active "Mark Applied" button is re-enabled so it can be
    // chosen again later.
    fireEvent.click(screen.getByRole("button", { name: "Not for me" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenLastCalledWith(
        "/api/feedback",
        expect.objectContaining({
          body: JSON.stringify({
            job_result_id: 1,
            feedback_type: "not_relevant",
            note: null,
          }),
        }),
      ),
    );
    expect(
      screen.getByRole("button", { name: "Mark Applied" }),
    ).not.toBeDisabled();
    expect(screen.getByRole("button", { name: "Not for me" })).toBeDisabled();
  });

  it("asks for confirmation before blocking a company", () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    renderGrid([job()]);
    fireEvent.keyDown(window, { key: "j" });
    fireEvent.keyDown(window, { key: "b" });
    expect(confirmSpy).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it("rolls the optimistic chip back when the server rejects", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "nope" }), { status: 500 })),
    );
    renderGrid([job()]);
    fireEvent.keyDown(window, { key: "j" });
    fireEvent.keyDown(window, { key: "a" });
    expect(await screen.findByText("nope")).toBeInTheDocument();
    expect(screen.queryByText("applied")).not.toBeInTheDocument();
  });

  it("flags suspicious rows with the severity badge", () => {
    renderGrid([job({ suspicious: true })]);
    expect(screen.getByText("Suspicious")).toBeInTheDocument();
  });

  it("toggles full-screen focus mode", () => {
    renderGrid([job()]);
    const grid = screen.getByTestId("results-grid");
    expect(grid.className).not.toContain("fixed");
    fireEvent.click(screen.getByRole("button", { name: "Focus mode" }));
    expect(screen.getByTestId("results-grid").className).toContain("fixed");
    fireEvent.click(screen.getByRole("button", { name: "Exit focus mode" }));
    expect(screen.getByTestId("results-grid").className).not.toContain("fixed");
  });

  it("hides the note field until 'Add a note' is clicked", () => {
    renderGrid([job()]);
    fireEvent.click(screen.getByText("Frontend Engineer")); // expand
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Add a note/ }));
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });

  it("sends the trimmed note along with the next reaction", async () => {
    renderGrid([job()]);
    fireEvent.click(screen.getByText("Frontend Engineer"));
    fireEvent.click(screen.getByRole("button", { name: /Add a note/ }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "  too senior for me  " },
    });
    // Tap the "Not for me" reaction in the expanded detail.
    fireEvent.click(screen.getByRole("button", { name: "Not for me" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/feedback",
        expect.objectContaining({
          body: JSON.stringify({
            job_result_id: 1,
            feedback_type: "not_relevant",
            note: "too senior for me",
          }),
        }),
      ),
    );
  });

  it("backfills a note onto an already-given reaction via 'Save note'", async () => {
    // Server-hydrated: this job already has an "applied" reaction.
    renderGrid([job({ feedback: "applied" })]);
    fireEvent.click(screen.getByText("Frontend Engineer"));
    fireEvent.click(screen.getByRole("button", { name: /Add a note/ }));
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "great culture fit" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save note" }));
    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith(
        "/api/feedback",
        expect.objectContaining({
          body: JSON.stringify({
            job_result_id: 1,
            feedback_type: "applied",
            note: "great culture fit",
          }),
        }),
      ),
    );
  });
});

it("shows seven review leads with percentage estimates and no approved section", () => {
  renderGrid(Array.from({ length: 7 }, (_, i) =>
    job({ id: i + 1, title: "Role " + i, ai_verdict: null, reviewLead: true })));
  expect(screen.getAllByRole("listitem")).toHaveLength(7);
  expect(screen.getAllByText("91%")).toHaveLength(7);
  expect(screen.getByText(/CV fit is an estimate/)).toBeInTheDocument();
});

it("follows visible section order when navigating with J", () => {
  renderGrid([job({ id: 1, origin: "global" }), job({ id: 2, origin: "local", title: "Local job" })]);
  fireEvent.keyDown(window, { key: "j" });
  expect(screen.getByText("Local job").closest("[data-focused]")).not.toBeNull();
});

it("filters saved roles by location and restores them without a reload", () => {
  renderGrid([job({ location: "Nablus" }), job({ id: 2, title: "Accountant" })]);
  const field = screen.getByRole("searchbox");
  fireEvent.change(field, { target: { value: "nablus" } });
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  fireEvent.change(field, { target: { value: "missing" } });
  fireEvent.click(screen.getByText("Clear search"));
  expect(screen.getAllByRole("listitem")).toHaveLength(2);
});

it("prevents conflicting keyboard verdicts while a save is pending", () => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
  try {
    renderGrid([job()]);
    for (const key of ["j", "a", "b"]) fireEvent.keyDown(window, { key });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(confirm).not.toHaveBeenCalled();
  } finally { confirm.mockRestore(); }
});

it("preserves native Enter on links while a job is focused", () => {
  renderGrid([job()]);
  fireEvent.keyDown(window, { key: "j" });
  const link = document.body.appendChild(document.createElement("a"));
  link.href = "/dashboard/tracker";
  try { expect(fireEvent.keyDown(link, { key: "Enter" })).toBe(true); }
  finally { link.remove(); }
});

it("sorts within eligibility groups and keeps keyboard selection on visible rows", () => {
  renderGrid([job({ title: "First", match_percentage: 60 }),
    job({ id: 2, title: "Second", match_percentage: 88 }),
    job({ id: 3, title: "Check location", reviewLead: true, match_percentage: 95 })]);
  fireEvent.click(screen.getByRole("button", { name: "Highest fit first" }));
  expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("Second");
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  expect(screen.getAllByRole("listitem")).toHaveLength(1);
  fireEvent.keyDown(window, {key:"j"});
  expect(screen.getByText("Check location").closest("[data-focused]")).not.toBeNull();
  fireEvent.click(screen.getByRole("button", {name:/Check location/}));
  expect(screen.getByRole("button", {name:/Check location/})).toHaveAttribute("aria-expanded","true");
});

it("compares distinct jobs, represents missing scores and swaps duplicate selections", () => {
  renderGrid([job({title:"One", tech_fit:null}), job({id:2, title:"Two", reviewLead:true})]);
  fireEvent.click(screen.getByRole("button", {name:"Compare roles"}));
  expect(screen.getByText("Unknown")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("First role"), {target:{value:"2"}});
  expect(screen.getByLabelText("Second role")).toHaveValue("1");
  expect(screen.getByLabelText("First role")).toHaveValue("2");
  fireEvent.change(screen.getByRole("searchbox"), {target:{value:"One"}});
  expect(screen.queryByText("Compare roles")).toBeNull();
});

it("does not present unknown hiring eligibility as a zero logistics score", () => {
  renderGrid([job({reviewLead:true, logistics_fit:0, ai_verdict:"No direct CV overlap verified."})]);
  fireEvent.focus(screen.getByRole("img"));
  expect(screen.getByRole("tooltip")).not.toHaveTextContent("Logistics");
  expect(screen.getByText("Estimated CV fit")).toBeInTheDocument();
});
