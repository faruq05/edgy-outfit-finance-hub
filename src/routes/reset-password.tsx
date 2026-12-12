import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updatePassword, useSession } from "@/lib/auth";

// Opened from the password-reset email (the link signs the user in for this one step),
// or from the account button in the app header to change a password.
export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({ meta: [{ title: "Choose a new password — Edgy Outfit" }] }),
  component: ResetPassword,
});

function ResetPassword() {
  const { data: session, isPending } = useSession();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("Choose a password of at least 8 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true);
    const { error } = await updatePassword(password);
    setBusy(false);
    if (error) setError(error);
    else setDone(true);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-8">
        <img src="/logo.png" alt="Edgy Outfit" className="mb-6 h-9 w-auto" />
        <h1 className="text-xl font-semibold">Choose a new password</h1>
        {isPending ? (
          <p className="mt-4 text-sm text-muted-foreground">Checking your link…</p>
        ) : !session ? (
          <div className="mt-4 text-sm text-muted-foreground">
            <p>
              This link has expired or was already used. Ask for a new one from “Forgot password?”
              on the sign-in screen.
            </p>
            <Button asChild className="mt-6">
              <Link to="/">Back to sign in</Link>
            </Button>
          </div>
        ) : done ? (
          <div className="mt-4 text-sm">
            <p>Your password is changed.</p>
            <Button className="mt-6" onClick={() => void navigate({ to: "/dashboard" })}>
              Go to dashboard
            </Button>
          </div>
        ) : (
          <form onSubmit={(e) => void submit(e)} className="mt-6 flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">Signed in as {session.user.email}</p>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="confirm-password">Repeat new password</Label>
              <Input
                id="confirm-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </div>
            {error && (
              <p
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
              >
                {error}
              </p>
            )}
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save new password"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
