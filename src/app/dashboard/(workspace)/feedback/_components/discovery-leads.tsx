import { createClient } from "@/lib/supabase/server";
import { ArrowUpRight } from "lucide-react";

type Lead = { title:string; company:string; location:string; term:string; url:string };

function safeLead(value: unknown): value is Lead {
  if (!value || typeof value !== "object") return false;
  const lead = value as Record<string,unknown>;
  return ["title","company","location","term","url"].every(key => typeof lead[key] === "string")
    && /^https:\/\/www\.(?:indeed\.com\/viewjob\?jk=[a-zA-Z0-9_-]+|linkedin\.com\/jobs\/view\/\d+)$/.test(String(lead.url));
}

export async function DiscoveryLeads({ runId }: { runId: number }) {
  let leads: Lead[];
  try {
    const db = await createClient();
    const { data, error } = await db.rpc("discovery_leads", { target_run: runId });
    if (error || !Array.isArray(data)) return null;
    leads = data.filter(safeLead).slice(0,3);
  } catch {
    return null;
  }
  if (!leads.length) return null;
  return (
    <section aria-labelledby="discovery-title" className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
      <h2 id="discovery-title" className="font-semibold text-[var(--text-primary)]">Extra leads from automatic search</h2>
      <p className="mt-1 text-sm text-[var(--text-secondary)]">
        These jobs passed basic checks and were not scored by AI. Check the requirements before applying.
      </p>
      <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
        {leads.map(lead => (
          <li key={lead.url} className="py-3">
            <a href={lead.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-[var(--accent-400)] hover:underline">
              {lead.title}<ArrowUpRight aria-hidden className="size-4" />
            </a>
            <p className="text-sm text-[var(--text-secondary)]">{[lead.company,lead.location].filter(Boolean).join(" · ")}</p>
            <p className="mt-1 text-xs text-[var(--text-tertiary)]">Found by searching for “{lead.term}”</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
