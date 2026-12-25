// Published references only. Limits may be shared across keys.
export const sources = [
  {
    name: "Groq",
    url: "https://console.groq.com/docs/rate-limits",
    text: "GPT-OSS 120B free tier per organization · 10 requests/min, 100/day · 8,000 tokens/min, 200,000/day. Checked 25 Dec 2026.",
  },
  {
    name: "Cerebras",
    url: "https://inference-docs.cerebras.ai/support/rate-limits",
    text: "Trial credits expire after 30 days. No recurring free allowance assumed.",
  },
  {
    name: "Gemini",
    url: "https://ai.google.dev/gemini-api/docs/rate-limits",
    text: "Flash Lite and embeddings have project and tier limits. Daily requests reset at midnight Pacific time.",
  },
];

export function purpose(model: string) {
  switch (model) {
    case "gpt-oss-120b":
      return "Job review and feedback analysis";
    case "openai/gpt-oss-120b":
      return "Job review, feedback and CV tailoring";
    case "gemini-3.1-flash-lite":
      return "Careers pages and second-pass reviews";
    case "gemini-embedding-001":
      return "CV and job ranking";
    case "gemini-embedding-2":
      return "Feedback retrieval";
    default:
      return "Recorded model";
  }
}
