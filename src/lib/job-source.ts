// Results and bookmarks retain the canonical listing link across runs.
export function jobSource(url?: string | null): string | null {
  if (!url) return null;
  if (url.startsWith("https://remotefirstjobs.com/")) return "Remote First Jobs";
  if (url.startsWith("https://www.realworkfromanywhere.com/jobs/")) return "Real Work From Anywhere";
  if (url.startsWith("https://www.python.org/jobs/")) return "Python.org";
  if (url.startsWith("https://news.ycombinator.com/item?id=")) return "Hacker News";
  return null;
}
