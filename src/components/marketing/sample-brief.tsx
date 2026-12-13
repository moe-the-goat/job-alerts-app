"use client";
import { useState } from "react";
import { Bookmark, Check, ChevronDown } from "lucide-react";

const examples = [
  [
    "Backend engineer",
    "Cedar Labs",
    "Ramallah",
    "91%",
    "Build and test Python APIs for a payments team.",
    "Your sample CV includes Python and PostgreSQL. The office is in Ramallah.",
  ],
  [
    "Data analyst",
    "Fieldwork",
    "Remote",
    "84%",
    "Turn delivery data into reports using SQL and Tableau.",
    "SQL matches the sample CV. Check which countries the employer hires from.",
  ],
  [
    "Product engineering intern",
    "Studio Noon",
    "Nablus",
    "78%",
    "Prototype React components and test them with customers.",
    "The sample CV includes React. Check the required graduation date.",
  ],
];

export function SampleBrief() {
  const [open, setOpen] = useState<number | null>(0);
  const [saved, setSaved] = useState<number[]>([]);
  const [savedOnly, setSavedOnly] = useState(false);
  return (
    <section id="sample" className="sample">
      <div>
        <h2>
          Inside your
          <br /> <em>shortlist.</em>
        </h2>
        <p className="example-note">
          Try these sample roles. Open one to compare the requirements with a
          sample CV, or bookmark it for later.
        </p>
        <p className="mt-4 text-sm" aria-live="polite">
          {saved.length
            ? "Saved in this demo · " + saved.length
            : "Demo only · No account needed"}
        </p>
      </div>
      <div>
        <div className="role-switch" role="group" aria-label="Sample roles">
          <button aria-pressed={!savedOnly} onClick={() => setSavedOnly(false)}>
            All roles
          </button>
          <button aria-pressed={savedOnly} onClick={() => setSavedOnly(true)}>
            Saved ({saved.length})
          </button>
        </div>
        {savedOnly && !saved.length && (
          <p className="py-6">
            No bookmarks yet.{" "}
            <button className="underline" onClick={() => setSavedOnly(false)}>
              Browse sample roles
            </button>
          </p>
        )}
        {examples.map(([title, company, location, fit, role, reason], i) => {
          const active = saved.includes(i);
          if (savedOnly && !active) return null;
          return (
            <article key={title}>
              <div className="flex items-center">
                <button
                  aria-expanded={open === i}
                  className="flex flex-1 items-center gap-3 py-5 text-left"
                  onClick={() => setOpen(open === i ? null : i)}
                >
                  <span className="fit">
                    {fit}
                    <small>CV fit</small>
                  </span>
                  <span className="flex-1 font-semibold">
                    {title}
                    <small className="block font-normal text-[var(--text-secondary)]">
                      {company} · {location}
                    </small>
                  </span>
                  <ChevronDown
                    aria-hidden
                    size={16}
                    className={open === i ? "rotate-180" : ""}
                  />
                </button>
                <button
                  className="p-3"
                  aria-label={"Save " + title}
                  aria-pressed={active}
                  onClick={() =>
                    setSaved(
                      active ? saved.filter((n) => n !== i) : [...saved, i],
                    )
                  }
                >
                  {active ? (
                    <span className="saved-stamp">
                      <Check size={16} />
                      Saved
                    </span>
                  ) : (
                    <Bookmark size={19} />
                  )}
                </button>
              </div>
              {open === i && (
                <div className="row-detail-enter pb-6 text-sm leading-relaxed">
                  {role}
                  <p className="mt-1 text-[var(--text-secondary)]">{reason}</p>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
