# Reading AI usage in the private beta

Open **Admin → Analytics → AI usage**. The day changes at midnight in Asia/Jerusalem. Compare the same dates, model and account scope before reconciling totals against a provider console. One organization or project can serve multiple keys and applications.

## What generates requests

| Activity | Models and trigger | What changes the count |
| --- | --- | --- |
| Scheduled and manual searches | The half-hour scheduler and hourly backup check for due users. An idle check makes no model calls. | Jobs, deduplication, cache hits, filters, retries and the number of due users vary. |
| Ranking | Gemini embedding-001 for the CV and jobs, embedding-2 for feedback retrieval | Cached vectors skip calls. A vector is only comparable within its model space. |
| Job review | Cerebras GPT-OSS 120B and Groq openai/gpt-oss-120b, then Gemini 3.1 Flash Lite for secondary reviews | Default shortlist budget of 55 plus 5 wildcards, up to 4 primary attempts per call. Secondary cap of 25 with up to 3 attempts per call. These are configuration limits, not daily consumption. |
| Local collection | Gemini 3.1 Flash Lite extracts careers listings | One shared collection can serve multiple users. Shared calls appear once, outside individual totals. |
| Feedback digest | Cerebras and Groq for summary and critique | Scheduled at 07:00 UTC on days 1, 6, 11, 16, 21 and 26. Work depends on eligible feedback. |
| CV tailoring | Groq on demand in the web app | Product limits of 10 suggestions and 3 rewrites per day. Cached responses need no new inference. |

## What the provider can confirm

Public references checked December 12, 2026. These describe example tiers. Check the signed-in console for the active account, billing plan and balance.

- [Groq rate limits](https://console.groq.com/docs/rate-limits) list GPT-OSS 120B free organization limits of 30 requests/minute, 1,000 requests/day, 8,000 tokens/minute and 200,000 tokens/day. A sampled response can show remaining daily requests and remaining minute tokens. Read the timestamp. A new call elsewhere can change both. [Published pricing](https://console.groq.com/docs/model/openai/gpt-oss-120b) per million tokens is $0.33 input, $0.17 cached input and $0.71 output.
- [Cerebras rate limits](https://inference-docs.cerebras.ai/support/rate-limits) list trial organization limits of 5 requests/minute, 30,000 uncached and 90,000 total tokens/minute, and 1 million tokens/hour and per day. Trial eligibility, remaining credits and any paid agreement require the console.
- [Gemini limits](https://ai.google.dev/gemini-api/docs/rate-limits) depend on project, tier and model. Daily quotas reset at midnight Pacific time. Check [AI Studio](https://aistudio.google.com/rate-limit) for active quotas. [Standard paid text pricing](https://ai.google.dev/gemini-api/docs/pricing) per million tokens is $0.25 input and $1.50 output for Gemini 3.1 Flash Lite, $0.15 for embedding-001 and $0.20 for embedding-2. Free-tier eligibility is separate.

Do not multiply limits by the number of keys. Combined reported tokens lack the input, output, cache, free-tier and invoice adjustments needed to compute spend. Missing balances stay unknown.

## Counting and rollout

1. After review, apply migration 0031 after 0019, then release the app and worker. The service role writes counter batches without CVs, prompts, responses or credentials.
2. User batch inserts increment the existing daily table in the same transaction. The dashboard combines those daily rows with shared batches only. Historical rows retain totals but lack detailed workflow and token coverage. Past missing calls cannot be backfilled from those counters.
3. Compare a finished workflow's saved attempts with its batch rows and the daily change. A failed request is a subset of attempts. Token totals only include reported values. Peak is the highest recorded count in a single process window, so concurrent workers may exceed it.
4. A process killed before flushing, an unconfirmed write or retries internal to an SDK can cause differences from provider records. Only a confirmed missing table enables the worker's legacy per-user write. A timeout does not trigger an extra increment. For reconciliation, check workflow logs and provider usage for the same time interval.
5. Roll back the callers first if necessary. Leave the additive table in place to preserve observations and the old daily report.
