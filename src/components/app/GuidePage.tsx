import { useMemo, useState, type ComponentType } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  Contact,
  FileText,
  HandCoins,
  History,
  Keyboard,
  LayoutDashboard,
  LayoutGrid,
  PackagePlus,
  Receipt,
  Search,
  Settings,
  Shirt,
  ShoppingBag,
  Truck,
  Upload,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { getGuideFn, type GuideEntry as Entry } from "@/lib/guide.functions";

const ICONS: Record<string, ComponentType<{ className?: string }>> = {
  BarChart3, BookOpen, CalendarDays, Contact, FileText, HandCoins, History, Keyboard, LayoutDashboard,
  LayoutGrid, PackagePlus, Receipt, Search, Settings, Shirt, ShoppingBag, Truck, Upload, Users, Wallet,
};

export function GuidePage() {
  const [q, setQ] = useState("");
  const fetchGuide = useServerFn(getGuideFn);
  const guide = useQuery({ queryKey: ["admin-guide"], queryFn: () => fetchGuide(), staleTime: Infinity });
  const match = (e: Entry) => {
    const needle = q.trim().toLowerCase();
    return (
      !needle || [e.title, e.what, ...e.steps, e.tip ?? ""].join(" ").toLowerCase().includes(needle)
    );
  };
  const pages = useMemo(() => (guide.data?.pages ?? []).filter(match), [q, guide.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const blocks = useMemo(() => (guide.data?.blocks ?? []).filter(match), [q, guide.data]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-primary/30 bg-primary/5 p-5">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <BookOpen className="size-5 text-primary" /> How this app works
        </h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          A simple explanation of every page and every button you will see. Only admins can see this
          tab. Tap a topic to open it.
        </p>
        <div className="relative mt-4 max-w-md">
          <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input
            className="pl-8 pr-8"
            placeholder="Search the guide, e.g. break-even, receipt, stock"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {q && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQ("")}
              className="absolute right-2 top-2.5 text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>
      {guide.isLoading && <p className="py-8 text-center text-sm text-muted-foreground">Loading the guide…</p>}
      {guide.error && <p className="py-8 text-center text-sm text-destructive">{guide.error.message}</p>}
      <GuideSection title="Pages" entries={pages} />
      <GuideSection title="Buttons and building blocks" entries={blocks} />
      {guide.data && !pages.length && !blocks.length && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Nothing in the guide matches "{q}".
        </p>
      )}
    </div>
  );
}

function GuideSection({ title, entries }: { title: string; entries: Entry[] }) {
  if (!entries.length) return null;
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {title}
      </h3>
      <Accordion type="multiple" className="rounded-xl border border-border bg-card px-4">
        {entries.map((e) => {
          const Icon = ICONS[e.icon] ?? BookOpen;
          return (
          <AccordionItem key={e.title} value={e.title} className="border-border">
            <AccordionTrigger className="hover:no-underline">
              <span className="flex items-center gap-3 text-left">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-secondary text-primary">
                  <Icon className="size-4" />
                </span>
                <span>
                  <span className="block font-medium">{e.title}</span>
                  <span className="block text-xs font-normal text-muted-foreground">{e.what}</span>
                </span>
              </span>
            </AccordionTrigger>
            <AccordionContent>
              <ul className="ml-11 list-disc space-y-1.5 pl-4 text-sm text-muted-foreground marker:text-primary">
                {e.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
              {e.to && (
                <Link
                  to={e.to}
                  className="ml-11 mt-3 inline-block text-sm text-primary hover:underline"
                >
                  Open {e.title.replace(" (admin)", "")} →
                </Link>
              )}
            </AccordionContent>
          </AccordionItem>
          );
        })}
      </Accordion>
    </section>
  );
}
