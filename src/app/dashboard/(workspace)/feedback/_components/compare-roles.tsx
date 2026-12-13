import { useState } from "react";
import { ChevronDown, Columns2 } from "lucide-react";
import { fitLabel } from "../_lib/fit-label";
import type { JobWithFeedback } from "../_lib/types";

type Role = Pick<
  JobWithFeedback,
  | "id"
  | "title"
  | "company"
  | "location"
  | "match_percentage"
  | "tech_fit"
  | "experience_fit"
  | "reviewLead"
  | "ai_verdict"
  | "compensation"
>;

function Score({ label, value }: { label: string; value: number | null }) {
  const known = typeof value === "number" && value >= 0 && value <= 100;
  return (
    <div className="role-score">
      <span>{label}</span>
      <strong>{known ? value + "%" : "Unknown"}</strong>
      {known && <i aria-hidden="true" style={{ width: value + "%" }} />}
    </div>
  );
}

export function CompareRoles({ jobs }: { jobs: Role[] }) {
  const [pair, setPair] = useState<number[]>([]);
  const [open, setOpen] = useState(false);
  if (jobs.length < 2) return null;
  const first = jobs.find((job) => job.id === pair[0]) ?? jobs[0];
  const second =
    jobs.find((job) => job.id === pair[1] && job.id !== first.id) ??
    jobs.find((job) => job.id !== first.id)!;
  const visible = [first, second];

  return (
    <div className="compare">
      <button
        type="button"
        className="compare-toggle"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Columns2 size={17} /> Compare roles <ChevronDown size={16} />
      </button>
      {open && (
        <div className="compare-body">
          <p>
            CV fit estimates skills and experience. Check hiring restrictions
            separately.
          </p>
          <div className="compare-pair">
            {visible.map((role, index) => (
              <div key={index} className="compare-column">
                <select
                  aria-label={index ? "Second role" : "First role"}
                  value={role.id}
                  onChange={(event) => {
                    const id = Number(event.target.value);
                    const other = visible[1 - index];
                    const keep = id === other.id ? role.id : other.id;
                    setPair(index ? [keep, id] : [id, keep]);
                  }}
                >
                  {jobs.map((job) => (
                    <option key={job.id} value={job.id}>
                      {job.title || "Untitled role"} ·{" "}
                      {job.company || "Unknown employer"}
                    </option>
                  ))}
                </select>
                <div key={role.id}>
                  <strong>{role.title || "Untitled role"}</strong>
                  <p>
                    {role.company || "Unknown employer"} ·{" "}
                    {role.location || "Location unknown"}
                  </p>
                  <p className="compare-status">
                    {role.reviewLead ? "Review lead" : "Approved"}
                  </p>
                  <Score label={fitLabel(role)} value={role.match_percentage} />
                  <Score label="Technical" value={role.tech_fit} />
                  <Score label="Experience" value={role.experience_fit} />
                  <p>{role.compensation || "Pay not listed"}</p>
                  <p className="whitespace-pre-line">
                    {role.ai_verdict || "No assessment saved."}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
