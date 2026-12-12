// Published references only. Limits may be shared across keys.
export const sources = [
  {
    name: "Groq",
    url: "https://console.groq.com/docs/rate-limits",
    text: "GPT-OSS 120B free tier per organization · 30 requests/min, 1,000/day · 8,000 tokens/min, 200,000/day.",
  },
  {
    name: "Cerebras",
    url: "https://inference-docs.cerebras.ai/support/rate-limits",
    text: "GPT-OSS 120B trial per organization · 5 requests/min · 30,000 uncached and 90,000 total tokens/min · 1M tokens/day.",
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
