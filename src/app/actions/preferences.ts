"use server";

import { revalidatePath } from "next/cache";
import countries from "@/app/preferences/countries.json";
import { boardKeys } from "@/app/preferences/employer-links";
import { createClient } from "@/lib/supabase/server";
// Values + types live in a plain module — a "use server" file may only export
// async Server Actions, so constants imported from here by client components
// would otherwise become action references (see constants.ts).
import {
  CAREER_PATH_SLUGS,
  EXPERIENCE_LEVELS,
  FREQUENCY_HOURS,
  JOB_BOARDS,
  JOB_TYPES,
  MOBILITY_QUESTIONS,
  selectAutoSearchTerms,
  type ExperienceLevel,
  type FrequencyHours,
  type JobBoard,
  type JobType,
  type PrefState,
} from "@/app/preferences/constants";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clamp(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, Math.trunc(n)));
}

function parseBool(v: FormDataEntryValue | null): boolean {
  return v === "on" || v === "true" || v === "1";
}

function parseSites(raw: FormDataEntryValue | null): JobBoard[] {
  if (typeof raw !== "string" || raw.length === 0) return [];
  const tokens = raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const valid = new Set<string>(JOB_BOARDS);
  const out: JobBoard[] = [];
  for (const tok of tokens) {
    if (valid.has(tok) && !out.includes(tok as JobBoard)) {
      out.push(tok as JobBoard);
    }
  }
  return out;
}

export async function savePreferencesAction(
  _prev: PrefState | undefined,
  formData: FormData,
): Promise<PrefState> {
  const email = String(formData.get("notification_email") ?? "").trim().toLowerCase();
  const freq = Number(formData.get("frequency_hours") ?? 24);
  const isActive = parseBool(formData.get("is_active"));
  const mobility: Record<string, boolean | null> = {};
  const choices = formData.getAll("home_country");
  const links = formData.getAll("board_links");
  const boards = links.length === 1 && typeof links[0] === "string" ? boardKeys(links[0]) : null;
  if (links.length && !boards) {
    return { ok: false, error: "Use up to three direct Ashby, Greenhouse or Lever links. Open the employer application page first." };
  }
  const country = choices[0];
  if (choices.length && (choices.length !== 1 || typeof country !== "string" ||
      (country !== "" && !Object.prototype.hasOwnProperty.call(countries, country)))) {
    return { ok: false, error: "Choose a country from the list." };
  }
  for (const key of Object.keys(MOBILITY_QUESTIONS)) {
    const answers = formData.getAll(key);
    if (!answers.length) continue; // Older clients must preserve saved answers.
    const [value] = answers;
    if (answers.length !== 1 || (value !== "" && value !== "true" && value !== "false")) {
      return { ok: false, error: "Choose Yes, No or It depends for each travel preference." };
    }
    mobility[key] = value === "" ? null : value === "true";
  }
  // Min-match digest threshold: only email jobs scoring at/above this (0 = off).
  const minMatch = clamp(Number(formData.get("min_match_percentage") ?? 0), 0, 100);
  // Target seniority — anything outside the allowlist falls back to "entry".
  const rawLevel = String(formData.get("experience_level") ?? "entry");
  const experienceLevel: ExperienceLevel = EXPERIENCE_LEVELS.includes(
    rawLevel as ExperienceLevel,
  )
    ? (rawLevel as ExperienceLevel)
    : "entry";

  if (!EMAIL_RE.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  if (!FREQUENCY_HOURS.includes(freq as FrequencyHours)) {
    return { ok: false, error: "That frequency isn't supported." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Your session has expired. Please sign in again." };
  }

  const baseRow = {
    ...(boards ? { followed_boards: boards } : {}),
    ...(choices.length ? { home_country: country || null } : {}),
    ...mobility,
    user_id: user.id,
    notification_email: email,
    frequency_hours: freq,
    is_active: isActive,
    min_match_percentage: minMatch,
  };
  let { error } = await supabase.from("preferences").upsert(
    { ...baseRow, experience_level: experienceLevel },
    { onConflict: "user_id" },
  );
  // Deploy-order safety: if experience_level isn't in the live schema yet
  // (migration 0023 not applied), retry without it so saving still works —
  // the worker likewise treats a missing column as the 'entry' default.
  if (error && /experience_level/i.test(error.message)) {
    ({ error } = await supabase
      .from("preferences")
      .upsert(baseRow, { onConflict: "user_id" }));
  }
  if (error) return { ok: false, error: error.message };

  revalidatePath("/preferences");
  revalidatePath("/dashboard");
  return { ok: true, message: "Saved." };
}

// Max length of the user's steering note. Long enough for a few sentences of
// guidance, short enough to keep the prompt lean.
const MAX_NOTE_LENGTH = 1000;

/**
 * Save the user's free-text steering note (feedback-loop UI). The worker folds
 * it into every job verdict. Independent of the delivery prefs above so it can
 * be saved on its own. Empty → cleared.
 */
export async function savePreferenceNoteAction(
  _prev: PrefState | undefined,
  formData: FormData,
): Promise<PrefState> {
  const note = String(formData.get("preference_note") ?? "").trim().slice(0, MAX_NOTE_LENGTH);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Your session has expired. Please sign in again." };
  }

  // UPDATE (not upsert): the preferences row already exists from onboarding, and
  // we don't have the other NOT-NULL columns here to safely insert a new one.
  const { error } = await supabase
    .from("preferences")
    .update({ preference_note: note || null })
    .eq("user_id", user.id);
  if (error) return { ok: false, error: error.message };

  revalidatePath("/preferences");
  return { ok: true, message: note ? "Note saved." : "Note cleared." };
}

// --- Career paths (Tier 5a) ---

/** Sanitize the submitted path slugs against the catalog: lowercase, dedupe,
 *  drop anything not in CAREER_PATH_SLUGS. */
function parsePaths(raw: FormDataEntryValue | null): string[] {
  if (typeof raw !== "string" || raw.length === 0) return [];
  const valid = new Set<string>(CAREER_PATH_SLUGS);
  const out: string[] = [];
  for (const tok of raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)) {
    if (valid.has(tok) && !out.includes(tok)) out.push(tok);
  }
  return out;
}

// Curated auto-search rows for the chosen paths — deduped across paths and
// capped at MAX_AUTO_SEARCHES (curated, not "the biggest number"). Sensible
// worldwide-remote defaults; the user can tweak or delete any of them.
function buildAutoSearchRows(userId: string, paths: string[]): Record<string, unknown>[] {
  return selectAutoSearchTerms(paths).map((term) => ({
    user_id: userId,
    search_term: term,
    location: "Worldwide",
    sites: ["linkedin", "indeed"],
    job_type: null,
    is_remote: true,
    results_wanted: 30,
    hours_old: 72,
    country_indeed: "USA",
    is_active: true,
    origin: "auto",
  }));
}

// Replace the user's AUTO searches with a fresh set from their paths, leaving
// MANUAL searches untouched ("auto-suggest, never auto-destroy"). Returns the
// count created, or null when the `origin` column isn't in the schema yet
// (migration 0026 not applied) so callers can degrade quietly.
async function regenerateAutoSearches(
  supabase: SupabaseServerClient,
  userId: string,
  paths: string[],
): Promise<number | null> {
  const del = await supabase
    .from("search_queries")
    .delete()
    .eq("user_id", userId)
    .eq("origin", "auto");
  if (del.error) {
    if (/origin/i.test(del.error.message)) return null; // column missing → feature off
    throw new Error(del.error.message);
  }
  const rows = buildAutoSearchRows(userId, paths);
  if (rows.length === 0) return 0;
  const ins = await supabase.from("search_queries").insert(rows);
  if (ins.error) {
    if (/origin/i.test(ins.error.message)) return null;
    throw new Error(ins.error.message);
  }
  return rows.length;
}

export async function savePathsAction(
  _prev: PrefState | undefined,
  formData: FormData,
): Promise<PrefState> {
  const paths = parsePaths(formData.get("paths"));

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Your session has expired. Please sign in again." };
  }

  // UPDATE scoped to the caller (defense in depth on top of RLS). The row
  // already exists from onboarding.
  const { error } = await supabase
    .from("preferences")
    .update({ paths })
    .eq("user_id", user.id);
  if (error) return { ok: false, error: error.message };

  // One-time auto-seed: the FIRST time a user picks paths, generate a starter
  // set of searches from them (gated by searches_seeded so re-saving paths never
  // recreates them — after this, regeneration is a deliberate button press).
  let seeded = 0;
  if (paths.length > 0) {
    const { data: prefRow, error: prefErr } = await supabase
      .from("preferences")
      .select("searches_seeded")
      .eq("user_id", user.id)
      .maybeSingle<{ searches_seeded: boolean | null }>();
    if (!prefErr && prefRow && !prefRow.searches_seeded) {
      try {
        const n = await regenerateAutoSearches(supabase, user.id, paths);
        if (n && n > 0) {
          seeded = n;
          await supabase
            .from("preferences")
            .update({ searches_seeded: true })
            .eq("user_id", user.id);
        }
      } catch {
        // Best-effort — a seeding hiccup must never fail the paths save itself.
      }
    }
  }

  revalidatePath("/preferences");
  revalidatePath("/dashboard");
  const base = paths.length
    ? `Saved ${paths.length} path${paths.length === 1 ? "" : "s"}.`
    : "Paths cleared.";
  return {
    ok: true,
    message: seeded > 0 ? `${base} Created ${seeded} searches — review them below.` : base,
  };
}

/**
 * "Regenerate from paths" button: rebuild the auto searches from the user's
 * current paths, keeping every manual search intact. Explicit action (not gated
 * by searches_seeded) so the user can refresh after changing paths.
 */
export async function regenerateSearchesFromPathsAction(): Promise<PrefState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Your session has expired. Please sign in again." };
  }

  const { data: prefRow } = await supabase
    .from("preferences")
    .select("paths")
    .eq("user_id", user.id)
    .maybeSingle<{ paths: string[] | null }>();
  const paths = (prefRow?.paths ?? []).filter((p) => CAREER_PATH_SLUGS.includes(p));
  if (paths.length === 0) {
    return { ok: false, error: "Pick at least one career path first." };
  }

  let n: number | null;
  try {
    n = await regenerateAutoSearches(supabase, user.id, paths);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't regenerate searches." };
  }
  if (n === null) {
    return { ok: false, error: "Search generation isn't available yet — apply the latest update." };
  }
  await supabase
    .from("preferences")
    .update({ searches_seeded: true })
    .eq("user_id", user.id);

  revalidatePath("/preferences");
  revalidatePath("/dashboard");
  return {
    ok: true,
    message: `Regenerated ${n} search${n === 1 ? "" : "es"} from your paths — your own searches were kept.`,
  };
}

export type UpsertSearchInput = {
  id?: number;
  search_term: string;
  location: string;
  sites: JobBoard[];
  job_type: JobType | null;
  is_remote: boolean;
  results_wanted: number;
  hours_old: number;
  country_indeed: string;
  is_active: boolean;
};

export async function upsertSearchAction(
  _prev: PrefState | undefined,
  formData: FormData,
): Promise<PrefState> {
  const idRaw = formData.get("id");
  const id = idRaw && idRaw !== "" ? Number(idRaw) : undefined;

  const searchTerm = String(formData.get("search_term") ?? "").trim();
  const location = String(formData.get("location") ?? "").trim() || "Worldwide";
  const sites = parseSites(formData.get("sites"));
  const jobTypeRaw = String(formData.get("job_type") ?? "");
  const jobType =
    JOB_TYPES.includes(jobTypeRaw as JobType) ? (jobTypeRaw as JobType) : null;
  const isRemote = parseBool(formData.get("is_remote"));
  const resultsWanted = clamp(Number(formData.get("results_wanted") ?? 30), 1, 100);
  const hoursOld = clamp(Number(formData.get("hours_old") ?? 24), 1, 720);
  const countryIndeed =
    String(formData.get("country_indeed") ?? "").trim() || "USA";
  const isActive = parseBool(formData.get("is_active"));

  if (searchTerm.length < 2) {
    return { ok: false, error: "Search term is too short." };
  }
  if (sites.length === 0) {
    return { ok: false, error: "Pick at least one job board." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false, error: "Your session has expired. Please sign in again." };
  }

  // Anything the user adds OR edits by hand is tagged 'manual' so the
  // "Regenerate from paths" action never clobbers it (auto rows are 'auto').
  const row = {
    user_id: user.id,
    search_term: searchTerm,
    location,
    sites,
    job_type: jobType,
    is_remote: isRemote,
    results_wanted: resultsWanted,
    hours_old: hoursOld,
    country_indeed: countryIndeed,
    is_active: isActive,
    origin: "manual",
  };
  // Deploy-order safety: retry without `origin` if migration 0026 isn't applied.
  const rowNoOrigin = { ...row };
  delete (rowNoOrigin as Record<string, unknown>).origin;

  if (id) {
    let { error } = await supabase
      .from("search_queries")
      .update(row)
      .eq("id", id)
      .eq("user_id", user.id);
    if (error && /origin/i.test(error.message)) {
      ({ error } = await supabase
        .from("search_queries")
        .update(rowNoOrigin)
        .eq("id", id)
        .eq("user_id", user.id));
    }
    if (error) return { ok: false, error: error.message };
  } else {
    let { error } = await supabase.from("search_queries").insert(row);
    if (error && /origin/i.test(error.message)) {
      ({ error } = await supabase.from("search_queries").insert(rowNoOrigin));
    }
    if (error) return { ok: false, error: error.message };
  }

  revalidatePath("/preferences");
  revalidatePath("/dashboard");
  return { ok: true, message: id ? "Search updated." : "Search added." };
}

export async function deleteSearchAction(formData: FormData): Promise<void> {
  const id = Number(formData.get("id"));
  if (!id) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase.from("search_queries").delete().eq("id", id).eq("user_id", user.id);
  revalidatePath("/preferences");
  revalidatePath("/dashboard");
}

export async function toggleSearchAction(formData: FormData): Promise<void> {
  const id = Number(formData.get("id"));
  const next = parseBool(formData.get("next"));
  if (!id) return;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return;

  await supabase
    .from("search_queries")
    .update({ is_active: next })
    .eq("id", id)
    .eq("user_id", user.id);
  revalidatePath("/preferences");
  revalidatePath("/dashboard");
}
