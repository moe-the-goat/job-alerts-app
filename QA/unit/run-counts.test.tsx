import { expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { CountUp } from "@/components/ui/count-up";

it("shows real run counts even when a background tab suspends animation frames", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  try {
    const view = render(<CountUp value={680} />);
    expect(view.container).toHaveTextContent("680");
    view.rerender(<CountUp value={3} />);
    expect(view.container).toHaveTextContent("3");
    view.rerender(<CountUp value={0} />);
    expect(view.container).toHaveTextContent("0");
  } finally {
    vi.unstubAllGlobals();
  }
});
