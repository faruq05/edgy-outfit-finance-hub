import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { lovable } from "@/integrations/lovable-client";
import { HomeHero } from "@/components/landing/HomeHero";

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
  const signIn = async () => {
    const { error } = await lovable.auth.signIn(opts);
    if (!error) await router.invalidate();
  };
  return (
    <HomeHero
      onSignIn={() => void signIn()}
      error={search.error ? { title: "Sign-in didn't complete.", detail: search.error_description } : undefined}
    />
  );
}
