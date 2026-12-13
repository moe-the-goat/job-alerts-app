import { it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { SampleBrief } from "@/components/marketing/sample-brief";
import { LlmUsage } from "@/app/admin/_components/llm-usage";

it("keeps demo saves local and filters the sample shortlist", () => {
  render(<SampleBrief />);
  fireEvent.click(screen.getByRole("button", { name: "Save Backend engineer" }));
  expect(screen.getByText("Saved in this demo · 1")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Saved (1)" }));
  expect(screen.queryByText("Data analyst")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Save Backend engineer" }));
  fireEvent.click(screen.getByRole("button", { name: "Browse sample roles" }));
  expect(screen.getByText("Data analyst")).toBeInTheDocument();
});

it("keeps missing history distinct from an idle day and avoids made-up balances", () => {
  const empty = { byModel: [], byUser: [] };
  const data = { today: empty, week: empty, all: empty };
  const view = render(<LlmUsage data={{ ...data, missing: true }} />);
  expect(screen.getByRole("alert")).toHaveTextContent("could not be loaded");
  expect(screen.queryByText(/No requests/)).toBeNull();
  view.rerender(<LlmUsage data={data} />);
  expect(screen.getByText(/No requests/)).toBeInTheDocument();
  expect(
    screen.getByText(/Billing balances are unavailable/),
  ).toBeInTheDocument();
});
