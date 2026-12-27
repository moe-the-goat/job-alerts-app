import { expect, it } from "vitest";
import { jobSource } from "@/lib/job-source";

it("credits feed links without matching lookalike hosts or redirects", () => {
  expect(jobSource("https://remotefirstjobs.com/companies/x/jobs/test")).toBe("Remote First Jobs");
  expect(jobSource("https://news.ycombinator.com/item?id=12")).toBe("Hacker News");
  expect(jobSource("https://www.python.org/jobs/1/")).toBe("Python.org");
  expect(jobSource("https://www.realworkfromanywhere.com/jobs/dev")).toBe("Real Work From Anywhere");
  expect(jobSource("https://remotefirstjobs.com.example/jobs/test")).toBeNull();
  expect(jobSource("https://example.org/?q=https://remotefirstjobs.com/")).toBeNull();
  expect(jobSource(null)).toBeNull();
});
