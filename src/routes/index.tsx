import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { useSession } from "@/lib/auth";
import { HomeHero } from "@/components/landing/HomeHero";
import { AuthDialog } from "@/components/landing/AuthDialog";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>) =>
    z.object({ error: z.string().optional(), error_description: z.string().optional() }).parse({
      error: typeof s["error"] === "string" ? s["error"] : undefined,
      error_description:
        typeof s["error_description"] === "string" ? s["error_description"] : undefined,
    }),
  beforeLoad: ({ context, search }) => {
    if (context.session && !search.error) throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "Edgy Outfit — Finance Manager" },
      {
        name: "description",
        content: "Sign in to manage Edgy Outfit orders, cash, inventory, dues and shareholders.",
      },
      { property: "og:title", content: "Edgy Outfit — Finance Manager" },
      {
        property: "og:description",
        content: "Orders, cash, inventory, dues and shareholder accounts in one place.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { data: session } = useSession();
  const [open, setOpen] = useState(false);

  // Already signed in (or just opened an email confirmation link): go straight to the app.
  useEffect(() => {
    if (session && !search.error) void navigate({ to: "/dashboard" });
  }, [session, search.error, navigate]);

  return (
    <>
      <HomeHero
        onSignIn={() => setOpen(true)}
        error={
          search.error
            ? { title: "Sign-in didn't complete.", detail: search.error_description }
            : undefined
        }
      />
      <AuthDialog
        open={open}
        onOpenChange={setOpen}
        onSignedIn={() => void navigate({ to: "/dashboard" })}
      />
    </>
  );
}
