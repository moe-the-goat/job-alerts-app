// Plain (non-"use server") module for values + types shared between the
// preferences server actions and the client components that render the form.
//
// These MUST NOT live in actions/preferences.ts: that file is "use server",
// which marks every export as a Server Action reference. A client component
// importing a constant array from there receives an action stub instead of
// the array — so `FREQUENCY_HOURS.includes(...)` throws
// "includes is not a function" at runtime. Keeping the constants here, in an
// ordinary module, lets both the client and the server action import the real
// values.

export type PrefState = {
  ok: boolean;
  error?: string;
  message?: string;
};

export const FREQUENCY_HOURS = [1, 24, 48, 168] as const;
export type FrequencyHours = (typeof FREQUENCY_HOURS)[number];

// Target seniority the user is aiming for. Drives the worker's per-user
// seniority filters (an entry-level user has senior roles filtered out; a
// mid/senior user keeps them) and the AI verdict prompt. Default "entry".
export const EXPERIENCE_LEVELS = ["entry", "mid", "senior"] as const;
export type ExperienceLevel = (typeof EXPERIENCE_LEVELS)[number];

// Career paths / tracks the user targets (multi-select). From Tier 5b these
// drive scrape targeting, per-user role weighting, filtering, and the verdict
// prompt. Curated on purpose — each maps to known-good search terms + a role
// tier worker-side, so the list stays short and legible rather than exhaustive.
export const CAREER_PATHS = [
  { slug: "backend", label: "Backend", hint: "APIs, services, databases" },
  { slug: "frontend", label: "Frontend", hint: "Web UI, React / Vue" },
  { slug: "fullstack", label: "Full-Stack", hint: "End-to-end web" },
  { slug: "mobile", label: "Mobile", hint: "iOS / Android" },
  { slug: "ai_ml", label: "AI / ML", hint: "LLMs, models, GenAI" },
  { slug: "data_science", label: "Data Science", hint: "Modeling, analytics" },
  { slug: "data_analysis", label: "Data Analysis", hint: "BI, dashboards, SQL" },
  { slug: "data_engineering", label: "Data Engineering", hint: "Pipelines, warehouses" },
  { slug: "devops", label: "DevOps / SRE", hint: "Cloud, CI/CD, infra" },
  { slug: "qa", label: "QA / Test", hint: "Test automation" },
  { slug: "security", label: "Security", hint: "AppSec, infosec" },
  { slug: "embedded", label: "Embedded", hint: "Firmware, systems" },
  { slug: "game", label: "Game Dev", hint: "Engines, gameplay" },
] as const;
export type CareerPathSlug = (typeof CAREER_PATHS)[number]["slug"];
export const CAREER_PATH_SLUGS: readonly string[] = CAREER_PATHS.map((p) => p.slug);

// Curated search terms each path seeds (Tier 5c). Ordered strongest-first —
// the round-robin selector below takes terms in this order, so put the title
// that captures the most real postings at the top. Curated over exhaustive:
// strong distinct queries beat dozens of near-duplicates that just multiply
// scraping + embedding cost (see the cost analysis). Note the generic
// "Software Engineer" under backend/fullstack — a huge share of relevant
// postings use the generic title and no path-specific term matches them.
export const PATH_SEARCH_TERMS: Record<string, string[]> = {
  backend: [
    "Backend Developer",
    "Software Engineer",
    "Backend Engineer",
    "Python Developer",
    "Node.js Developer",
  ],
  frontend: [
    "Frontend Developer",
    "React Developer",
    "Frontend Engineer",
    "Web Developer",
  ],
  fullstack: [
    "Full Stack Developer",
    "Software Engineer",
    "Full Stack Engineer",
    "Web Developer",
  ],
  mobile: [
    "Mobile Developer",
    "Android Developer",
    "iOS Developer",
    "React Native Developer",
    "Flutter Developer",
  ],
  ai_ml: [
    "Machine Learning Engineer",
    "AI Engineer",
    "LLM Engineer",
    "Deep Learning Engineer",
    "NLP Engineer",
  ],
  data_science: [
    "Data Scientist",
    "Applied Scientist",
    "Machine Learning Scientist",
  ],
  data_analysis: [
    "Data Analyst",
    "Business Intelligence Analyst",
    "BI Developer",
    "Business Analyst",
  ],
  data_engineering: [
    "Data Engineer",
    "Analytics Engineer",
    "ETL Developer",
    "Big Data Engineer",
  ],
  devops: [
    "DevOps Engineer",
    "Site Reliability Engineer",
    "Cloud Engineer",
    "Platform Engineer",
    "Infrastructure Engineer",
  ],
  qa: [
    "QA Engineer",
    "Test Automation Engineer",
    "SDET",
    "Quality Assurance Analyst",
  ],
  security: [
    "Security Engineer",
    "Application Security Engineer",
    "Cybersecurity Analyst",
    "SOC Analyst",
  ],
  embedded: [
    "Embedded Software Engineer",
    "Firmware Engineer",
    "Embedded Systems Engineer",
    "IoT Engineer",
  ],
  game: [
    "Game Developer",
    "Unity Developer",
    "Gameplay Programmer",
    "Unreal Engine Developer",
  ],
};
export const MAX_AUTO_SEARCHES = 12;

/**
 * Deduped, capped search terms for the chosen paths (Tier 5c seeding).
 *
 * ROUND-ROBIN across paths, not path-by-path: every chosen path lands its
 * strongest term before any path gets its second. The old sequential fill
 * meant a user picking 5 paths had the whole cap eaten by the first two-
 * three paths and the rest got ZERO searches — the exact "my paths aren't
 * covered" failure. One path picked → that path's full curated list.
 */
export function selectAutoSearchTerms(paths: string[]): string[] {
  const lists = paths.map((slug) => PATH_SEARCH_TERMS[slug] ?? []);
  const longest = Math.max(0, ...lists.map((l) => l.length));
  const out: string[] = [];
  const seen = new Set<string>();
  for (let rank = 0; rank < longest && out.length < MAX_AUTO_SEARCHES; rank++) {
    for (const list of lists) {
      if (out.length >= MAX_AUTO_SEARCHES) break;
      const term = list[rank];
      if (!term) continue;
      const key = term.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(term);
      }
    }
  }
  return out;
}

export const JOB_BOARDS = [
  "linkedin",
  "indeed",
  "glassdoor",
  "zip_recruiter",
  "google",
] as const;
export type JobBoard = (typeof JOB_BOARDS)[number];

export const JOB_TYPES = [
  "fulltime",
  "internship",
  "contract",
  "parttime",
] as const;
export type JobType = (typeof JOB_TYPES)[number];
export const MOBILITY_QUESTIONS = {
  willing_to_travel: "Can you travel for work?",
  willing_to_relocate: "Would you relocate abroad?",
  needs_visa_sponsorship: "Would you need visa sponsorship to work abroad?",
} as const;
export type MobilityPreferences = Record<keyof typeof MOBILITY_QUESTIONS, boolean | null>;
