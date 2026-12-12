import Link from "next/link";
import { cn } from "@/lib/utils";

interface LogoProps {
  size?: "sm" | "md" | "lg";
  href?: string;
  className?: string;
  /**
   * "default" renders the wordmark in the primary text color (for light
   * surfaces); "onMast" renders it in the masthead foreground so it reads on
   * the navy masthead. The mark itself is fixed brand color in both tones.
   */
  tone?: "default" | "onMast";
}

export function Logo({
  size = "md",
  href = "/",
  className,
  tone = "default",
}: LogoProps) {
  const sizes = {
    sm: { mark: "h-5 w-5", text: "text-sm" },
    md: { mark: "h-6 w-6", text: "text-[15px]" },
    lg: { mark: "h-7 w-7", text: "text-base" },
  } as const;
  const s = sizes[size];

  const inner = (
    <span
      className={cn(
        "wordmark inline-flex items-center gap-2 font-semibold tracking-tight",
        tone === "onMast"
          ? "text-[var(--mast-fg)]"
          : "text-[var(--text-primary)]",
        s.text,
        className,
      )}
    >
      <LogoMark className={s.mark} />
      <span>Job Alerts</span>
    </span>
  );

  if (!href) return inner;
  return (
    <Link
      href={href}
      className="outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] rounded-md"
    >
      {inner}
    </Link>
  );
}

export function LogoMark({ className }: { className?: string }) {
  return <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
    <circle cx="16" cy="16" r="16" fill="#f86a28"/>
    <path d="M4 14 28 7 17 24l-4-6-3 4v-6Z" fill="#fff8e5"/>
    <path d="m10 16 18-9-15 11-3 4Z" fill="#173f87"/>
  </svg>;
}
