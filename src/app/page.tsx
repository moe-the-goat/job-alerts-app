import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowDown, ArrowRight } from "lucide-react";
import { MarketingHeader } from "@/components/layout/marketing-header";
import { MarketingFooter } from "@/components/layout/marketing-footer";
import { SampleBrief } from "@/components/marketing/sample-brief";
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
      <main className="orchard">
        <section className="grove">
          <div className="grove-art" aria-hidden="true" />
          <div className="grove-copy">
            <h1>
              Find work
              <br /> <em>from Palestine.</em>
            </h1>
            <p>
              Get a personal shortlist of local and remote jobs by email. See
              how each role fits your CV and where you can apply.
            </p>
            <div className="grove-actions">
              <Link className="ink-action" href="/signup">
                Request access <ArrowRight size={18} />
              </Link>
              <a href="#sample">
                Try a shortlist <ArrowDown size={16} />
              </a>
            </div>
          </div>
        </section>
        <SampleBrief />
        <section
          id="how"
          className="itinerary"
          aria-label="How Job Alerts works"
        >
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
