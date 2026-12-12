import { it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Postcard } from "@/components/marketing/postcard";
import { LlmUsage } from "@/app/admin/_components/llm-usage";

it("turns over the sample and keeps saves local when turned back", () => {
  render(<Postcard />);
  fireEvent.click(
    screen.getByRole("button", { name: "Open a sample shortlist" }),
  );
  fireEvent.click(
    screen.getByRole("button", { name: "Save Backend engineer" }),
  );
  expect(screen.getByText("Saved in this demo · 1")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Turn postcard over" }));
  expect(
    screen.getByRole("button", { name: "Open a sample shortlist" }),
  ).toHaveAttribute("aria-expanded", "false");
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
