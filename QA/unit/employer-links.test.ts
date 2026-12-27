import { expect, it } from "vitest";
import { boardKeys, boardUrl, linkedinSearch } from "@/app/preferences/employer-links";

it("reuses a search without sharing unrelated profile data", () => {
  const url = new URL(linkedinSearch({search_term: "C++ & Python", location: "Ramallah",
    is_remote: true, job_type: "internship", hours_old: 24}));
  expect(url.origin).toBe("https://www.linkedin.com");
  expect(Object.fromEntries(url.searchParams)).toEqual({keywords: "C++ & Python", location: "Ramallah",
    f_WT: "2", f_JT: "I", f_TPR: "r86400"});
});

it("normalizes application links and enforces the subscription limit", () => {
  const keys = ["ashby:Sample", "lever:test", "greenhouse:acme"];
  const links = keys.map(boardUrl);
  expect(boardKeys(links.join("\n"))).toEqual(keys);
  expect(boardKeys(links.join("\n") + "\nhttps://jobs.lever.co/fourth")).toBeNull();
  expect(boardKeys(links[0] + "/12345678-1234-1234-1234-123456789abc/application?utm_source=abc")).toEqual([keys[0]]);
});
