import Link from "next/link";
import type { Metadata } from "next";
import { AuthShell } from "@/components/layout/auth-shell";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = {
  title: "Request access",
};

export default function SignupPage() {
  return (
    <AuthShell
      title="Request access"
      subtitle="Private beta · Invitations require approval."
      footer={
        <>
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-[var(--text-primary)] underline-offset-4 hover:underline"
          >
            Sign in
          </Link>
        </>
      }
    >
      <SignupForm />
    </AuthShell>
  );
}
