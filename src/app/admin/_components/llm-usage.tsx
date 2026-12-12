"use client";

import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import type { LlmDay, LlmUsageStats } from "../_lib/analytics";
import { purpose, sources } from "../_lib/llm-caps";

const ranges = { today: "Today", week: "7 days", all: "All history" };
const number = new Intl.NumberFormat("en-US").format;
const time = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jerusalem",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function LlmUsage({
  data,
  trend = [],
}: {
  data: LlmUsageStats;
  trend?: LlmDay[];
}) {
  const [range, setRange] = useState<keyof typeof ranges>("today");
  const { byModel, byUser } = data[range];
  const today = data.todayKey ?? "";
  const week = new Set(trend.slice(-7).map((d) => d.day));
  const batches = (data.batches ?? []).filter(
    (b) =>
      b.day <= today &&
      (range === "all" ||
        (range === "today" ? b.day === today : week.has(b.day))),
  );
  const groups = new Map<
    string,
    { requests: number; failed: number; tokens: number; runs: Set<string> }
  >();
  let reports = 0;
  for (const b of batches) {
    const row = groups.get(b.workflow) ?? {
      requests: 0,
      failed: 0,
      tokens: 0,
      runs: new Set<string>(),
    };
    row.requests += b.requests;
    row.failed += b.requests_failed;
    row.tokens += Number(b.tokens);
    if (b.workflow_run) row.runs.add(b.workflow_run);
    reports += b.token_reports;
    groups.set(b.workflow, row);
  }
  const total = byModel.reduce((n, m) => n + m.requests, 0);
  const failed = byModel.reduce((n, m) => n + m.requestsFailed, 0);
  const tokens = byModel.reduce((n, m) => n + m.tokens, 0);
  const peak = Math.max(1, ...trend.map((d) => d.requests));
  const latest = batches
    .filter(
      (b) =>
        b.provider === "Groq" &&
        b.observed_at &&
        (b.remaining_requests != null || b.remaining_tokens != null),
    )
    .sort((a, b) => Date.parse(b.observed_at!) - Date.parse(a.observed_at!))[0];

  return (
    <section id="ai-usage" className="ledger">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="issue-title text-3xl">AI usage</h2>
        <div className="flex gap-1" aria-label="Usage period">
          {(Object.keys(ranges) as (keyof typeof ranges)[]).map((key) => (
            <button
              key={key}
              aria-pressed={range === key}
              onClick={() => setRange(key)}
            >
              {ranges[key]}
            </button>
          ))}
        </div>
      </div>
      {data.missing ? (
        <p role="alert">
          Usage history could not be loaded. Check the database connection and
          migration 0019.
        </p>
      ) : (
        <>
          <p>
            As of {today} · Jerusalem time · Recorded AI requests, including
            retries
          </p>
          {data.detailMissing && (
            <p role="status">
              Daily counters only. Shared collection and workflow details are
              unavailable. Check migration 0031.
            </p>
          )}
          {!total ? (
            <p>No requests recorded in this period.</p>
          ) : (
            <>
              <dl className="totals">
                <div>
                  <dt>Requests</dt>
                  <dd>{number(total)}</dd>
                </div>
                <div>
                  <dt>Failed</dt>
                  <dd>{number(failed)}</dd>
                </div>
                <div>
                  <dt>Reported tokens</dt>
                  <dd>{reports || tokens ? number(tokens) : "Unknown"}</dd>
                </div>
              </dl>
              <div className="overflow-x-auto">
                <table>
                  <thead>
                    <tr>
                      <th>Provider and model</th>
                      <th>Requests</th>
                      <th>Failed</th>
                      <th>Tokens</th>
                      <th>Peak¹</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byModel.map((m) => (
                      <tr key={m.provider + m.model}>
                        <td>
                          <strong>{m.provider}</strong> · {m.model}
                          <small>{purpose(m.model)}</small>
                        </td>
                        <td>{number(m.requests)}</td>
                        <td>{number(m.requestsFailed)}</td>
                        <td>{m.tokens ? number(m.tokens) : "—"}</td>
                        <td>{m.peakRpm || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                ¹ Highest recorded 60-second count in one worker batch.
                Concurrent workers can exceed this. Token coverage confirmed for{" "}
                {number(reports)} of {number(total)} calls. Older records lack
                coverage details.
              </p>
              <details>
                <summary>By workflow and user</summary>
                {!groups.size && (
                  <p>Workflow attribution unavailable for these records.</p>
                )}
                {[...groups].map(([name, r]) => (
                  <p key={name}>
                    <strong>{name}</strong>
                    {r.runs.size > 0 && <> · {r.runs.size} runs</>} ·{" "}
                    {number(r.requests)} calls · {r.failed} failed ·{" "}
                    {r.tokens ? number(r.tokens) + " tokens" : "tokens unknown"}
                  </p>
                ))}
                <p>Earlier calls may appear only in user totals.</p>
                {byUser.map((u, i) => (
                  <p key={i}>
                    {u.email} · {u.provider} / {u.model} · {number(u.requests)}{" "}
                    calls ·{" "}
                    {u.tokens ? number(u.tokens) + " tokens" : "tokens unknown"}
                  </p>
                ))}
              </details>
            </>
          )}
          {trend.length > 0 && (
            <details>
              <summary>Daily totals · last {trend.length} days</summary>
              {trend
                .slice()
                .reverse()
                .map((d) => (
                  <div className="usage-day" key={d.day}>
                    <time>{d.day}</time>
                    <meter
                      min={0}
                      max={peak}
                      value={d.requests}
                      aria-label={d.day + " requests"}
                    />
                    <span>
                      {number(d.requests)} calls ·{" "}
                      {d.tokens ? number(d.tokens) + " tokens" : "—"}
                    </span>
                  </div>
                ))}
            </details>
          )}
        </>
      )}
      <details>
        <summary>Limits and remaining credits</summary>
        <p>
          Billing balances are unavailable. Keys can share a quota. These
          published limits may differ from your plan.
        </p>
        {latest && (
          <p>
            <strong>Last Groq response</strong> ·{" "}
            {time.format(new Date(latest.observed_at!))} · {latest.workflow} ·{" "}
            {latest.model}
            <br />
            Remaining at that moment for one account ·{" "}
            {latest.remaining_requests ?? "unknown"} daily requests ·{" "}
            {latest.remaining_tokens ?? "unknown"} tokens in the minute window.
          </p>
        )}
        {sources.map((s) => (
          <p key={s.name}>
            <a href={s.url} target="_blank" rel="noreferrer">
              {s.name} <ArrowUpRight size={13} className="inline" />
            </a>{" "}
            {s.text}
          </p>
        ))}
        <p>
          <a
            href="https://aistudio.google.com/rate-limit"
            target="_blank"
            rel="noreferrer"
          >
            Open Google AI Studio
          </a>{" "}
          to check the active project.
        </p>
      </details>
    </section>
  );
}
