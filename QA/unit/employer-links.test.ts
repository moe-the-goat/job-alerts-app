import { expect, it } from "vitest";
import { boardKeys, boardUrl } from "@/app/preferences/employer-links";

it.each(["jobs.lever.co", "jobs.ashbyhq.com", "job-boards.greenhouse.io",
  "boards.greenhouse.io", "job-boards.eu.greenhouse.io"])("rejects incomplete %s links while typing", host => {
  expect(boardKeys("https://" + host)).toBeNull();
  expect(boardKeys("https://" + host + "/")).toBeNull();
});

it("normalizes application links and enforces the subscription limit", () => {
  const keys = ["ashby:Sample", "lever:test", "greenhouse:acme"];
  const links = keys.map(boardUrl);
  expect(boardKeys(links.join("\n"))).toEqual(keys);
  expect(boardKeys(links.join("\n") + "\nhttps://jobs.lever.co/fourth")).toBeNull();
  expect(boardKeys(links[0] + "/12345678-1234-1234-1234-123456789abc/application?utm_source=abc")).toEqual([keys[0]]);
});
