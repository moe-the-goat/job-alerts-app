import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SearchLearning } from "@/app/preferences/search-learning";
import { changeLearning } from "@/app/actions/search-learning";

vi.mock("@/app/actions/search-learning", () => ({ changeLearning: vi.fn() }));
const initial = { enabled: true, revision: "v1", changed: "time", count: 9, days: 30 };

it("explains when the weekly window allows a tie break", () => {
  render(<SearchLearning initial={{ ...initial, days:90, count:10 }} />);
  expect(screen.getByText(/10 qualifying searches in 90 days/)).toBeVisible();
  expect(screen.getByText(/Ready to try alternative titles/)).toBeVisible();
  expect(screen.getByText(/follow your usual email threshold/)).toBeVisible();
});

it("only switches after a successful save and requires reset confirmation", async () => {
  render(<SearchLearning initial={initial} />);
  const toggle = screen.getByRole("switch");
  expect(toggle).toHaveAttribute("aria-checked", "true");
  vi.mocked(changeLearning).mockResolvedValueOnce(null);
  fireEvent.click(toggle);
  await screen.findByRole("alert");
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle).toHaveAttribute("aria-checked", "true");
  vi.mocked(changeLearning).mockResolvedValueOnce({ enabled:false, revision:"v1", changed:"t2" });
  fireEvent.click(toggle);
  await screen.findByText(/Learning is paused/);
  await waitFor(() => expect(screen.getByText("Reset learning")).toBeEnabled());
  expect(toggle).toHaveAttribute("aria-checked", "false");
  fireEvent.click(screen.getByText("Reset learning"));
  fireEvent.click(screen.getByText("Cancel"));
  expect(changeLearning).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByText("Reset learning"));
  vi.mocked(changeLearning).mockResolvedValueOnce({ enabled:false, revision:"v2", changed:"t3" });
  fireEvent.click(screen.getByText("Clear history"));
  await screen.findByText(/History cleared/);
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(changeLearning).toHaveBeenLastCalledWith("reset", "v1", "t2");
  expect(toggle).toHaveAttribute("aria-checked", "false");
  vi.mocked(changeLearning).mockResolvedValueOnce({ enabled:true, revision:"v2", changed:"t4" });
  fireEvent.click(toggle);
  await screen.findByText(/0 of 10/);
});

it("never presents a missing preference as enabled", () => {
  render(<SearchLearning initial={null} />);
  expect(screen.queryByRole("switch")).toBeNull();
});

it("distinguishes older title evidence from fresh ranking progress", () => {
  render(<SearchLearning initial={{ ...initial, count: 0 }} />);
  expect(screen.getByText(/0 of 10 qualifying searches/)).toBeVisible();
  expect(screen.getByText(/older matches/i)).toBeVisible();
  expect(screen.getByText(/three employers/i)).toBeVisible();
});
