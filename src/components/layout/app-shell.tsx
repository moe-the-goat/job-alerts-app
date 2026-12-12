import { Masthead } from "@/components/layout/masthead";

interface AppShellProps {
  email: string | null | undefined;
  children: React.ReactNode;
}

export function AppShell({ email, children }: AppShellProps) {
  return (
    <div className="flex min-h-screen flex-col">
      <Masthead variant="app" email={email} />
      <main className="desk mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-7 sm:px-6">
        {children}
      </main>
    </div>
  );
}
