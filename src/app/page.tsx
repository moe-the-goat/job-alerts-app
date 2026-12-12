import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { MarketingHeader } from "@/components/layout/marketing-header";
import { MarketingFooter } from "@/components/layout/marketing-footer";
import { Postcard } from "@/components/marketing/postcard";
import { createClient } from "@/lib/supabase/server";

export default async function Home() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect("/dashboard");
  return (
    <>
      <MarketingHeader />
      <main className="edition">
        <section className="cover">
          <div className="cover-copy">
            <div className="air-label">
              Air mail <span lang="ar">بريد جوي</span>
            </div>
            <h1>
              Jobs worth <em>opening.</em>
            </h1>
            <p>
              Get a shortlist built around your CV. See what fits, what to check
              and where to apply, straight from your inbox.
            </p>
            <div className="flex flex-wrap items-center gap-6">
              <Link className="ink-action" href="/signup">
                Request access <ArrowRight size={18} />
              </Link>
              <span className="text-sm text-[var(--text-secondary)]">
                Private beta · By approval
              </span>
            </div>
          </div>
          <Postcard />
        </section>
        <section className="itinerary" aria-label="How Job Alerts works">
          <h2>How it works</h2>
          <ol>
            <li>
              <strong>Request an invite</strong>We review each request and email
              you a decision.
            </li>
            <li>
              <strong>Set your search</strong>Once approved, add your CV and
              choose where and how often to look.
            </li>
            <li>
              <strong>Check your mail</strong>Review your shortlist, save roles
              and track your applications.
            </li>
          </ol>
        </section>
      </main>
      <MarketingFooter />
    </>
  );
}
