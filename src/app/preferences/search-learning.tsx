"use client";

import { useState, useTransition } from "react";
import { Switch } from "@/components/ui/switch";
import { changeLearning } from "@/app/actions/search-learning";

export type LearningState = {
  days: number;
  enabled: boolean;
  revision: string;
  changed: string;
  count: number | null;
};

export function SearchLearning({ initial }: { initial: LearningState | null }) {
  const [saved, setSaved] = useState(initial);
  const [confirm, setConfirm] = useState(false);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  if (!saved) return <p className="text-sm">Automatic search learning is unavailable.</p>;

  function save(action: "on" | "off" | "reset") {
    if (!saved || pending) return;
    const { revision, changed, count } = saved;
    setFailed(false);
    setMessage("");
    start(async () => {
      try {
        const next = await changeLearning(action, revision, changed);
        if (!next) return setFailed(true);
        setSaved({ ...next, days: saved.days, count: action === "reset" ? 0 : count });
        setConfirm(false);
        setMessage(action === "reset" ? "History cleared. Your feedback is unchanged." : "Saved.");
      } catch {
        setFailed(true);
      }
    });
  }

  const button = "font-medium underline underline-offset-4 disabled:opacity-50";
  return (
    <div className="space-y-3 border-b border-[var(--border-subtle)] pb-5 text-sm text-[var(--text-secondary)]">
      <Switch label="Automatic search learning" checked={saved.enabled} disabled={pending}
        onCheckedChange={on => save(on ? "on" : "off")}
        description={`After 10 qualifying searches in ${saved.days} days, recent results can help break ties between comparable matches.`} />
      <div className="space-y-2 pl-12">
        <p>{!saved.enabled ? "Learning is paused. Your next search uses the original order and your manual feedback."
          : saved.count === null ? "Progress unavailable."
          : saved.count < 10 ? saved.count + " of 10 qualifying searches for ranking. The original order is still in use."
          : "Ready to try alternative titles and break ties between comparable matches."}</p>
        {saved.enabled && saved.count !== null && saved.count < 10 && (
          <p className="text-xs">Older matches from three searches and three employers can help us try a related title earlier if they share a skill on your current CV. They don’t advance the ranking counter.</p>
        )}
        <p className="text-xs">New discoveries compete for the same AI reviews as other jobs. Approved matches appear on your shortlist and follow your usual email threshold. Your saved searches stay unchanged.</p>
        <p className="text-xs">Only successful searches with eligible skill matches count. Pausing keeps recent history. Your feedback and note always apply.</p>
        {confirm ? (
          <div className="space-y-2">
            <p>Clear automatic history and stop using older matches? Your feedback, note and saved searches will stay.</p>
            <div className="flex gap-4">
              <button type="button" className={button} disabled={pending} onClick={() => save("reset")}>Clear history</button>
              <button type="button" className={button} disabled={pending} onClick={() => setConfirm(false)}>Cancel</button>
            </div>
          </div>
        ) : (
          <button type="button" className={button} disabled={pending} onClick={() => setConfirm(true)}>Reset learning</button>
        )}
        <p role="status">{pending ? "Saving…" : message}</p>
        {failed && <p role="alert">Couldn’t confirm the change. Refresh to check your current settings.</p>}
      </div>
    </div>
  );
}
