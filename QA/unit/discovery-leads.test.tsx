import { it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { DiscoveryLeads } from "@/app/dashboard/(workspace)/feedback/_components/discovery-leads";

const { rpc } = vi.hoisted(() => ({ rpc:vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({createClient:async () => ({rpc})}));

it("shows unscored leads separately and rejects unsafe links", async () => {
  const lead = {url:"https://www.indeed.com/viewjob?jk=abc",title:"Firmware Engineer",
    company:"Company",location:"Worldwide",term:"firmware engineer"};
  rpc.mockResolvedValueOnce({data:[lead,{...lead,url:"https://www.indeed.com.evil.org/viewjob?jk=fake"},
    {...lead,url:"javascript:alert(1)"}]});
  render(await DiscoveryLeads({runId:21}));
  expect(rpc).toHaveBeenCalledWith("discovery_leads",{target_run:21});
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(screen.getByRole("link")).toHaveAttribute("href",lead.url);
  expect(screen.getByText(/not scored by AI/i)).toBeVisible();
});

it("leaves the normal dashboard alone if disabled or unavailable", async () => {
  for (const response of [{data:[]},{error:{code:"missing"}}]) {
    rpc.mockResolvedValueOnce(response);
    expect(await DiscoveryLeads({runId:22})).toBeNull();
  }
  rpc.mockRejectedValueOnce(new Error("unavailable"));
  expect(await DiscoveryLeads({runId:22})).toBeNull();
});
