import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { generatePassword, inviteMessage, type TeamRole } from "@/lib/team";
import { createTeamMemberFn, removeTeamMemberFn, resetTeamPasswordFn } from "@/lib/team.functions";
import { NativeSelect } from "@/components/v3/kit";

// Admin tools: create a team account (email, role, password) and reset a password.
// Nothing is emailed. After saving, the admin copies the message and sends it on WhatsApp.
export function TeamMembers() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>("staff");
  const [password, setPassword] = useState(() => generatePassword());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [resetEmail, setResetEmail] = useState("");
  const [resetPassword, setResetPassword] = useState(() => generatePassword());
  const [resetBusy, setResetBusy] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const [removeEmail, setRemoveEmail] = useState("");
  const [removeBusy, setRemoveBusy] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  const remove = async (e: FormEvent) => {
    e.preventDefault();
    setRemoveError(null);
    if (
      !window.confirm(
        `Remove ${removeEmail.trim()} from the team? They will no longer be able to sign in. This cannot be undone.`,
      )
    )
      return;
    setRemoveBusy(true);
    try {
      const done = await removeTeamMemberFn({ data: { email: removeEmail } });
      setRemoveEmail("");
      await queryClient.invalidateQueries();
      toast.success(`Removed ${done.email}`);
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : "Could not remove the member.");
    } finally {
      setRemoveBusy(false);
    }
  };

  const site = typeof window === "undefined" ? "" : window.location.origin;

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const made = await createTeamMemberFn({ data: { email, password, role } });
      setMessage(inviteMessage({ site, email: made.email, password, role: made.role }));
      setEmail("");
      setPassword(generatePassword());
      await queryClient.invalidateQueries();
      toast.success("Account created");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the account.");
    } finally {
      setBusy(false);
    }
  };

  const reset = async (e: FormEvent) => {
    e.preventDefault();
    setResetBusy(true);
    setResetError(null);
    setResetMessage(null);
    try {
      const done = await resetTeamPasswordFn({
        data: { email: resetEmail, password: resetPassword },
      });
      setResetMessage(
        [
          "Your Edgy Outfit password was changed.",
          `Open: ${site}`,
          `Email: ${done.email}`,
          `Password: ${resetPassword}`,
        ].join("\n"),
      );
      setResetPassword(generatePassword());
      toast.success("Password changed");
    } catch (err) {
      setResetError(err instanceof Error ? err.message : "Could not change the password.");
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <section className="rounded-xl border border-border bg-card p-5 text-sm">
        <h2 className="font-semibold">Add a team member</h2>
        <p className="mt-1 text-muted-foreground">
          Choose the role, type their email, and set a password (or keep the suggested one). Nothing
          is emailed: copy the message and send it on WhatsApp.
        </p>
        <form onSubmit={(e) => void create(e)} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1">
            <span className="text-muted-foreground">Role</span>
            <NativeSelect value={role} onChange={(e) => setRole(e.target.value as TeamRole)}>
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </NativeSelect>
          </label>
          <label className="grid gap-1">
            <span className="text-muted-foreground">Email</span>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="grid gap-1 sm:col-span-2">
            <span className="text-muted-foreground">Password (8 or more characters)</span>
            <div className="flex gap-2">
              <Input
                required
                minLength={8}
                maxLength={72}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="font-mono"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => setPassword(generatePassword())}
              >
                New
              </Button>
            </div>
          </label>
          {error && (
            <p
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 sm:col-span-2"
            >
              {error}
            </p>
          )}
          <div className="sm:col-span-2">
            <Button type="submit" disabled={busy}>
              {busy ? "Creating…" : "Create account"}
            </Button>
          </div>
        </form>
        {message && <ShareBox title="Account created. Send this to them:" message={message} />}
      </section>

      <section className="rounded-xl border border-destructive/40 bg-card p-5 text-sm">
        <h2 className="font-semibold">Remove a team member</h2>
        <p className="mt-1 text-muted-foreground">
          They lose all access and can no longer sign in. You can't remove your own account.
        </p>
        <form onSubmit={(e) => void remove(e)} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 sm:col-span-2">
            <span className="text-muted-foreground">Email</span>
            <Input
              type="email"
              required
              value={removeEmail}
              onChange={(e) => setRemoveEmail(e.target.value)}
            />
          </label>
          {removeError && (
            <p
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 sm:col-span-2"
            >
              {removeError}
            </p>
          )}
          <div className="sm:col-span-2">
            <Button type="submit" variant="destructive" disabled={removeBusy}>
              {removeBusy ? "Removing…" : "Remove member"}
            </Button>
          </div>
        </form>
      </section>

      <section className="rounded-xl border border-border bg-card p-5 text-sm">
        <h2 className="font-semibold">Reset a password</h2>
        <p className="mt-1 text-muted-foreground">
          For a team member who forgot theirs. Their old password stops working.
        </p>
        <form onSubmit={(e) => void reset(e)} className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1">
            <span className="text-muted-foreground">Email</span>
            <Input
              type="email"
              required
              value={resetEmail}
              onChange={(e) => setResetEmail(e.target.value)}
            />
          </label>
          <label className="grid gap-1">
            <span className="text-muted-foreground">New password</span>
            <div className="flex gap-2">
              <Input
                required
                minLength={8}
                maxLength={72}
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                className="font-mono"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => setResetPassword(generatePassword())}
              >
                New
              </Button>
            </div>
          </label>
          {resetError && (
            <p
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 sm:col-span-2"
            >
              {resetError}
            </p>
          )}
          <div className="sm:col-span-2">
            <Button type="submit" variant="outline" disabled={resetBusy}>
              {resetBusy ? "Saving…" : "Change password"}
            </Button>
          </div>
        </form>
        {resetMessage && (
          <ShareBox title="Password changed. Send this to them:" message={resetMessage} />
        )}
      </section>
    </div>
  );
}

function ShareBox({ title, message }: { title: string; message: string }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      toast.success("Copied");
    } catch {
      toast.error("Could not copy. Select the text and copy it.");
    }
  };
  return (
    <div className="mt-4 rounded-lg border border-primary/40 bg-primary/10 p-4">
      <p className="font-medium">{title}</p>
      <pre className="mt-2 whitespace-pre-wrap break-all font-mono text-xs">{message}</pre>
      <p className="mt-2 text-xs text-muted-foreground">
        This is shown only now. The password is not stored anywhere you can read it again.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => void copy()}>
          Copy
        </Button>
        <Button type="button" size="sm" variant="outline" asChild>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open WhatsApp
          </a>
        </Button>
      </div>
    </div>
  );
}
