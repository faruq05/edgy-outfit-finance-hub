import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { lovable } from "@/integrations/lovable-client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>) =>
    z.object({ error: z.string().optional(), error_description: z.string().optional() }).parse({
      error: typeof s["error"] === "string" ? s["error"] : undefined,
      error_description: typeof s["error_description"] === "string" ? s["error_description"] : undefined,
    }),
  beforeLoad: ({ context, search }) => {
    if (context.session && !search.error) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "Edgy Outfit — Finance Manager" },
      { name: "description", content: "Sign in to manage Edgy Outfit orders, cash, inventory, dues and shareholders." },
      { property: "og:title", content: "Edgy Outfit — Finance Manager" },
      { property: "og:description", content: "Orders, cash, inventory, dues and shareholder accounts in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  const search = Route.useSearch();
  const router = useRouter();
  const opts = { callbackURL: "/dashboard", errorCallbackURL: "/", locale: "en" };
  const after = async (p: Promise<{ error?: unknown }>) => {
    const { error } = await p;
    if (!error) await router.invalidate();
  };
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between p-6">
        <span className="text-lg font-semibold tracking-tight">EDGY<span className="text-primary">OUTFIT</span></span>
        <Button variant="ghost" onClick={() => after(lovable.auth.signIn(opts))}>Sign in</Button>
      </header>
      <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 p-6 md:grid-cols-2">
        <div>
          <p className="text-sm font-medium uppercase tracking-[0.2em] text-primary">Finance Manager · 2027</p>
          <h1 className="mt-4 text-5xl font-bold leading-tight tracking-tight md:text-6xl">
            Every taka,<br />every order,<br /><span className="text-primary">in one place.</span>
          </h1>
          <p className="mt-6 max-w-md text-muted-foreground">
            The Edgy Outfit tracker, online: orders and profit, wallets, stock, dues, shareholders, reminders and monthly reports.
          </p>
          {search.error && (
            <div className="mt-6 rounded-lg border border-destructive/50 bg-card p-4 text-sm">
              <p className="font-medium">Sign-in didn't complete.</p>
              {search.error_description && <p className="mt-1 text-muted-foreground">{search.error_description}</p>}
            </div>
          )}
          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="lg" className="hover:bg-primary-hover" onClick={() => after(lovable.auth.signIn(opts))}>
              {search.error ? "Try signing in again" : "Sign in"}
            </Button>
            <Button size="lg" variant="secondary" onClick={() => after(lovable.auth.signUp(opts))}>Create account</Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          {[
            ["Business value", "Cash + stock + assets + dues"],
            ["Wallets", "Cash, bKash, Nagad, Bank"],
            ["Break-even", "Per product, automatic"],
            ["Reports", "Monthly PDF & CSV"],
          ].map(([t, d]) => (
            <div key={t} className="rounded-xl border border-border bg-card p-5">
              <div className="mb-6 h-1 w-10 rounded bg-primary" />
              <div className="font-semibold">{t}</div>
              <div className="text-sm text-muted-foreground">{d}</div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
