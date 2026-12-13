// Older leads may lack evidence. Only the worker’s paired excerpts establish overlap.
export function fitLabel(role: {
  reviewLead?: boolean;
  ai_verdict: string | null;
}) {
  const paired = /^CV: “.+” · Role: “.+”$/m.test(role.ai_verdict ?? "");
  return role.reviewLead && !paired ? "Estimated CV fit" : "CV fit";
}
