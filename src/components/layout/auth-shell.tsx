import { Postmark } from "@/components/brand/postmark";
import { Masthead } from "@/components/layout/masthead";

interface AuthShellProps {
  title: string;
  subtitle?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export function AuthShell({ title, subtitle, footer, children }: AuthShellProps) {
  return (
    <div className="relative flex min-h-screen flex-col">
      <Masthead variant="back" />

      <main className="entry">
        <div className="entry-print"><div aria-hidden="true" className="arrival" /><Postmark /></div>
        <div className="entry-form animate-fade-in-up">
          <div className="text-left">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                {subtitle}
              </p>
            )}
          </div>

          <div className="mt-8">
            {children}
          </div>

          {footer && (
            <div className="mt-6 text-center text-sm text-[var(--text-secondary)]">
              {footer}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
