import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ArrowRight, BarChart3, Boxes, Coins, Target, Wallet2, Users2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";

const WORDS = ["order", "wallet", "product", "due", "share", "taka"];

const FEATURES: { icon: ReactNode; title: string; text: string }[] = [
  { icon: <Target className="size-5" />, title: "Break-even, per product", text: "Purchase cost recovered, what is left, and profit after break-even, updated by every sale." },
  { icon: <Wallet2 className="size-5" />, title: "Every wallet, live", text: "Cash, bKash, Nagad and bank balances from real orders, purchases and expenses." },
  { icon: <Boxes className="size-5" />, title: "Stock that checks itself", text: "Sales are blocked if they would take a product below zero. Low stock shows up early." },
  { icon: <Users2 className="size-5" />, title: "Shareholders & valuation", text: "Ownership, value per share and a saved valuation every month." },
  { icon: <BarChart3 className="size-5" />, title: "Reports on a schedule", text: "Monthly and yearly reports, exported as PDF, Excel or CSV." },
  { icon: <ShieldCheck className="size-5" />, title: "Invite-only access", text: "Only invited teammates can sign in, with admin and staff roles." },
];

/** Types and deletes each word in turn. With reduced motion the first word just stays. */
function useTypewriter(words: string[]) {
  const [index, setIndex] = useState(0);
  const [count, setCount] = useState((words[0] ?? "").length);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const word = words[index] ?? "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!deleting && count < word.length) timer = setTimeout(() => setCount(count + 1), 90);
    else if (!deleting) timer = setTimeout(() => setDeleting(true), 1400);
    else if (count > 0) timer = setTimeout(() => setCount(count - 1), 45);
    else {
      setDeleting(false);
      setIndex((index + 1) % words.length);
    }
    return () => clearTimeout(timer);
  }, [index, count, deleting, words]);
  return (words[index] ?? "").slice(0, count);
}

function TiltCard({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || e.pointerType === "touch") return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.transform = `perspective(700px) rotateX(${(0.5 - y) * 10}deg) rotateY(${(x - 0.5) * 12}deg) translateY(-2px)`;
    el.style.setProperty("--mx", `${x * 100}%`);
    el.style.setProperty("--my", `${y * 100}%`);
  };
  const leave = () => {
    if (ref.current) ref.current.style.transform = "";
  };
  return (
    <div
      ref={ref}
      onPointerMove={move}
      onPointerLeave={leave}
      className="group relative overflow-hidden rounded-2xl border border-border bg-card/60 p-5 backdrop-blur transition-[transform,border-color] duration-200 ease-out hover:border-primary/60"
      style={{ transformStyle: "preserve-3d" }}
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: "radial-gradient(240px circle at var(--mx, 50%) var(--my, 50%), color-mix(in oklch, var(--primary) 22%, transparent), transparent 70%)" }}
      />
      <div className="relative">{children}</div>
    </div>
  );
}

export function HomeHero({ onSignIn, error }: { onSignIn: () => void; error?: { title: string; detail?: string | undefined } | undefined }) {
  const word = useTypewriter(WORDS);
  const stage = useRef<HTMLDivElement>(null);

  // A soft light follows the pointer across the whole page.
  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const el = stage.current;
    if (!el) return;
    el.style.setProperty("--px", `${e.clientX}px`);
    el.style.setProperty("--py", `${e.clientY}px`);
  };

  return (
    <div ref={stage} onPointerMove={follow} className="relative min-h-screen overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-0 fx-grid" aria-hidden />
      <div className="fx-orb pointer-events-none absolute -left-32 top-10 size-[28rem] rounded-full bg-primary/15 blur-[110px]" aria-hidden />
      <div className="fx-orb pointer-events-none absolute -right-24 top-1/3 size-[24rem] rounded-full bg-chart-5/15 blur-[110px]" style={{ animationDelay: "-6s" }} aria-hidden />
      <div
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{ background: "radial-gradient(520px circle at var(--px, 50%) var(--py, 30%), color-mix(in oklch, var(--primary) 12%, transparent), transparent 65%)" }}
        aria-hidden
      />

      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between p-6">
        <div className="flex items-center gap-3">
          <img src="/logo.png" alt="Edgy Outfit" className="h-9 w-auto" />
          <span className="hidden text-sm font-semibold tracking-[0.25em] text-muted-foreground sm:block">FINANCE HUB</span>
        </div>
        <Button variant="ghost" onClick={onSignIn}>Sign in</Button>
      </header>

      <main className="relative mx-auto w-full max-w-6xl px-6 pb-20">
        <section className="grid items-center gap-10 py-10 md:grid-cols-[1.1fr_0.9fr] md:py-16">
          <div>
            <p className="fx-rise inline-flex items-center gap-2 rounded-full border border-primary/40 bg-primary/10 px-3 py-1 text-xs font-medium uppercase tracking-[0.2em] text-primary">
              <span className="size-1.5 rounded-full bg-primary" /> Finance Manager · 2027
            </p>
            <h1 className="fx-rise mt-6 text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl md:text-6xl" style={{ animationDelay: "0.1s" }}>
              Every <span className="fx-text-glow">{word}</span>
              <span className="fx-caret text-primary">|</span>
              <br />
              in one place.
            </h1>
            <p className="fx-rise mt-6 max-w-md text-muted-foreground" style={{ animationDelay: "0.2s" }}>
              Orders and profit, wallets, stock, dues, shareholders, reminders and monthly reports for Edgy Outfit, all calculated for you.
            </p>
            {error && (
              <div role="alert" className="mt-6 rounded-lg border border-destructive/50 bg-card p-4 text-sm">
                <p className="font-medium">{error.title}</p>
                {error.detail && <p className="mt-1 text-muted-foreground">{error.detail}</p>}
              </div>
            )}
            <div className="fx-rise mt-8 flex flex-wrap items-center gap-4" style={{ animationDelay: "0.3s" }}>
              <Button size="lg" onClick={onSignIn} className="fx-sweep relative overflow-hidden shadow-[0_0_32px_-4px_var(--primary)] hover:bg-primary-hover">
                {error ? "Try signing in again" : "Sign in"} <ArrowRight className="size-4" />
              </Button>
              <span className="text-xs text-muted-foreground">Google or email code · invited teammates only</span>
            </div>
          </div>

          <div className="relative grid place-items-center">
            <div className="absolute size-72 rounded-full bg-primary/20 blur-[90px]" aria-hidden />
            <img src="/logo.png" alt="Edgy Outfit logo" className="fx-float relative w-full max-w-md drop-shadow-[0_0_40px_color-mix(in_oklch,var(--primary)_35%,transparent)]" />
          </div>
        </section>

        <section aria-label="What it does" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <div key={f.title} className="fx-rise" style={{ animationDelay: `${0.35 + i * 0.07}s` }}>
              <TiltCard>
                <div className="mb-4 grid size-10 place-items-center rounded-lg bg-primary/15 text-primary">{f.icon}</div>
                <h2 className="font-semibold">{f.title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
              </TiltCard>
            </div>
          ))}
        </section>

        <p className="mt-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Coins className="size-3.5" /> All amounts in Bangladeshi taka (৳)
        </p>
      </main>
    </div>
  );
}
