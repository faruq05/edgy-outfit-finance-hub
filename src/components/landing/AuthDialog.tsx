import { useState, type FormEvent } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sendPasswordReset, signInWithPassword, signUp } from "@/lib/auth";

type Mode = "signin" | "signup" | "forgot";

const TITLES: Record<Mode, { title: string; description: string; action: string }> = {
  signin: { title: "Sign in", description: "Use the email your admin invited.", action: "Sign in" },
  signup: {
    title: "Create your account",
    description: "Use the exact email your admin invited. We'll email you a link to confirm it.",
    action: "Create account",
  },
  forgot: {
    title: "Reset your password",
    description: "We'll email you a link to choose a new password.",
    action: "Send reset link",
  },
};

export function AuthDialog({
  open,
  onOpenChange,
  onSignedIn,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSignedIn: () => void;
}) {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const switchTo = (next: Mode) => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "signin") {
        const { error } = await signInWithPassword(email, password);
        if (error) setError(error);
        else onSignedIn();
      } else if (mode === "signup") {
        if (password.length < 8) {
          setError("Choose a password of at least 8 characters.");
          return;
        }
        const { error, needsConfirmation } = await signUp(email, password, name);
        if (error) setError(error);
        else if (needsConfirmation)
          setNotice(`Check ${email.trim()} for a confirmation link, then sign in.`);
        else onSignedIn();
      } else {
        const { error } = await sendPasswordReset(email);
        if (error) setError(error);
        else setNotice(`If ${email.trim()} has an account, a reset link is on its way.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const t = TITLES[mode];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
          {mode === "signup" && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="auth-name">Your name</Label>
              <Input
                id="auth-name"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="auth-email">Email</Label>
            <Input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>
          {mode !== "forgot" && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="auth-password">Password</Label>
                {mode === "signin" && (
                  <button
                    type="button"
                    className="text-xs text-muted-foreground underline-offset-4 hover:underline"
                    onClick={() => switchTo("forgot")}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <Input
                id="auth-password"
                type="password"
                required
                minLength={mode === "signup" ? 8 : undefined}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
            >
              {error}
            </p>
          )}
          {notice && (
            <p
              role="status"
              className="rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm"
            >
              {notice}
            </p>
          )}
          <Button type="submit" disabled={busy}>
            {busy ? "Please wait…" : t.action}
          </Button>
        </form>
        <div className="text-center text-sm text-muted-foreground">
          {mode === "signin" ? (
            <>
              First time here?{" "}
              <button
                type="button"
                className="font-medium text-foreground underline-offset-4 hover:underline"
                onClick={() => switchTo("signup")}
              >
                Create an account
              </button>
            </>
          ) : (
            <button
              type="button"
              className="font-medium text-foreground underline-offset-4 hover:underline"
              onClick={() => switchTo("signin")}
            >
              Back to sign in
            </button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
