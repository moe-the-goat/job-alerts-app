import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { AppShell } from "@/components/layout/app-shell";
import { PreferencesSection } from "./preferences-section";
import { PathsSection } from "./paths-section";
import { SearchesSection } from "./searches-section";
import { AiLearningSection } from "./ai-learning-section";
import { GithubSection } from "./github-section";
import { FinishBar } from "./finish-bar";
import type { SearchRow } from "./types";

export const metadata: Metadata = {
  title: "Preferences",
};

async function learningProgress(db: Awaited<ReturnType<typeof createClient>>, owner: string, revision: string, days: number) {
  try {
    const { count, error } = await db.from("search_learning_runs")
      .select("run_id", { count: "exact", head: true })
      .eq("user_id", owner).eq("revision", revision).eq("healthy", true)
      .gte("created_at", new Date(Date.now() - days * 86400000).toISOString());
    return error ? null : count;
  } catch {
    return null;
  }
}

export default async function PreferencesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [prefsRes, searchesRes, githubRes] = await Promise.all([
    // select("*") (not an explicit column list) so a freshly-added column like
    // min_match_percentage never errors the load before its migration is applied
    // — missing columns simply read as undefined and fall back to the default.
    supabase
      .from("preferences")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("search_queries")
      .select(
        "id, search_term, location, sites, job_type, is_remote, results_wanted, hours_old, country_indeed, is_active, updated_at",
      )
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false }),
    // GitHub handle (Tier 6a) — degrades to "" if migration 0027 isn't applied
    // (the query returns an error + null data rather than throwing).
    supabase
      .from("profiles")
      .select("github_username")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  const githubUsername =
    ((githubRes.data as { github_username?: string | null } | null)?.github_username) ?? "";

  const prefs = prefsRes.data ?? {
    notification_email: user.email ?? "",
    frequency_hours: 24,
    is_active: true,
    next_run_at: null,
    min_match_percentage: 0,
    experience_level: "entry",
    paths: [] as string[],
    candidate_preferences: "",
    preference_note: "",
  };
  const searches: SearchRow[] = (searchesRes.data ?? []) as SearchRow[];
  let learning = null;
  if (typeof prefs.search_learning_enabled === "boolean" && prefs.learning_revision && prefs.learning_changed_at && prefs.learning_window_days) {
    learning = {
      enabled: prefs.search_learning_enabled, revision: prefs.learning_revision,
      changed: prefs.learning_changed_at, days: prefs.learning_window_days,
      count: await learningProgress(supabase, user.id, prefs.learning_revision, prefs.learning_window_days),
    };
  }

  return (
    <AppShell email={user.email}>
      <div className="animate-fade-in-up mb-10">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Dashboard
        </Link>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-4xl">
          Preferences
        </h1>
        <p className="mt-3 max-w-xl text-base leading-relaxed text-[var(--text-secondary)]">
          Changes take effect on your next search.
        </p>
      </div>

      <nav className="settings-index" aria-label="Preferences sections">{["Delivery", "Paths", "Searches", "Learning", "GitHub"].map((item) => <a key={item} href={"#" + item}>{item}</a>)}</nav>
      <div className="settings-body space-y-10">
        <div id="Delivery" className="scroll-mt-24" />
        <PreferencesSection
          initialEmail={prefs.notification_email}
          initialFrequency={prefs.frequency_hours}
          initialActive={prefs.is_active}
          initialMinMatch={prefs.min_match_percentage ?? 0}
          initialExperienceLevel={prefs.experience_level ?? "entry"}
          initialCountry={prefsRes.data?.home_country}
          initialBoards={prefsRes.data?.followed_boards}
          initialMobility={prefsRes.data && "needs_visa_sponsorship" in prefsRes.data ? {
            willing_to_travel: prefs.willing_to_travel,
            willing_to_relocate: prefs.willing_to_relocate,
            needs_visa_sponsorship: prefs.needs_visa_sponsorship,
          } : undefined}
          nextRunAt={prefs.next_run_at}
        />

        <div id="Paths" className="scroll-mt-24" />
        <PathsSection initialPaths={(prefs.paths as string[] | undefined) ?? []} />

        <div id="Searches" className="scroll-mt-24" />
        <SearchesSection initialSearches={searches} />

        <div id="Learning" className="scroll-mt-24" />
        <AiLearningSection
          learning={learning}
          learnedSummary={prefs.candidate_preferences ?? ""}
          initialNote={prefs.preference_note ?? ""}
        />

        <div id="GitHub" className="scroll-mt-24" />
        <GithubSection initialUsername={githubUsername} />

        <FinishBar />
      </div>
    </AppShell>
  );
}
