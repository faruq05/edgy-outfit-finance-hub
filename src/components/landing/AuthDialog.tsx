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
import { sendLoginCode, verifyLoginCode } from "@/lib/auth";

// Passwordless sign-in: a 6-digit code is emailed to the address, and the person types it here.
export function AuthDialog({
  open,
  onOpenChange,
  onSignedIn,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSignedIn: () => void;
}) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reset = () => {
    setStep("email");
    setCode("");
    setError(null);
    setNotice(null);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const sendCode = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { error } = await sendLoginCode(email);
      if (error) setError(error);
      else {
        setStep("code");
        setNotice(
          `We emailed ${email.trim()}. Type the 6-digit code below, or click the sign-in link in the email. It can take a minute.`,
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error } = await verifyLoginCode(email, code);
      if (error) setError(error);
      else onSignedIn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{step === "email" ? "Sign in" : "Enter your code"}</DialogTitle>
          <DialogDescription>
            {step === "email"
              ? "Enter the email your admin invited. We'll email you a code or a sign-in link. No password needed."
              : "Type the 6-digit code from the email, or click the link in it."}
          </DialogDescription>
        </DialogHeader>

        {step === "email" ? (
          <form onSubmit={(e) => void sendCode(e)} className="flex flex-col gap-4">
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
            {error && (
              <p
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
              >
                {error}
              </p>
            )}
            <Button type="submit" disabled={busy}>
              {busy ? "Sending…" : "Send code"}
            </Button>
          </form>
        ) : (
          <form onSubmit={(e) => void verify(e)} className="flex flex-col gap-4">
            {notice && (
              <p
                role="status"
                className="rounded-md border border-primary/40 bg-primary/10 px-3 py-2 text-sm"
              >
                {notice}
              </p>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="auth-code">6-digit code</Label>
              <Input
                id="auth-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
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
            <Button type="submit" disabled={busy || code.length !== 6}>
              {busy ? "Checking…" : "Sign in"}
            </Button>
            <div className="flex justify-between text-sm text-muted-foreground">
              <button
                type="button"
                className="underline-offset-4 hover:underline"
                onClick={() => reset()}
              >
                Use a different email
              </button>
              <button
                type="button"
                className="underline-offset-4 hover:underline"
                onClick={() => void sendCode()}
                disabled={busy}
              >
                Send a new code
              </button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
