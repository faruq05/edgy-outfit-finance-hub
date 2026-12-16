import {
  createFileRoute,
  redirect,
  Outlet,
  Link,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  LayoutDashboard,
  ShoppingBag,
  Shirt,
  Package,
  PackagePlus,
  Receipt,
  Wallet,
  HandCoins,
  Users,
  CalendarDays,
  FileText,
  BarChart3,
  Upload,
  Settings,
  LogOut,
  Menu,
  Contact,
  Truck,
  History,
  Archive,
  Landmark,
  Printer,
  Calculator,
  Percent,
} from "lucide-react";
import { claimMyInvitations, getSession, signOut as authSignOut, useSession } from "@/lib/auth";
import { useMyRoles } from "@/lib/data";
import { Button } from "@/components/ui/button";
import { GlobalSearch } from "@/components/app/GlobalSearch";
import { ChangePasswordDialog } from "@/components/app/ChangePasswordDialog";

export const Route = createFileRoute("/_authenticated")({
  // The sign-in session is kept in the browser, so these pages render there, after the check below.
  ssr: false,
  beforeLoad: async () => {
    const session = await getSession();
    if (!session) throw redirect({ to: "/" });
    return { session };
  },
  component: Layout,
});

// Pages grouped by what they are for, so the menu reads like the business.
const NAV = [
  { group: "", items: [{ to: "/dashboard", label: "Dashboard", icon: LayoutDashboard }] },
  {
    group: "Sales",
    items: [
      { to: "/orders", label: "Orders", icon: ShoppingBag },
      { to: "/customers", label: "Customers", icon: Contact },
    ],
  },
  {
    group: "Inventory",
    items: [
      { to: "/products", label: "Products", icon: Shirt },
      { to: "/supplies", label: "Accessories", icon: Package },
      { to: "/dtf", label: "DTF", icon: Printer },
    ],
  },
  {
    group: "Buying",
    items: [
      { to: "/purchases", label: "Purchases", icon: PackagePlus },
      { to: "/suppliers", label: "Suppliers", icon: Truck },
      { to: "/assets", label: "Assets", icon: Landmark },
    ],
  },
  {
    group: "Money",
    items: [
      { to: "/expenses", label: "Expenses", icon: Receipt },
      { to: "/accounts", label: "Cash & Accounts", icon: Wallet },
      { to: "/dues", label: "Receivables & Payables", icon: HandCoins },
      { to: "/reports", label: "Reports", icon: BarChart3 },
    ],
  },
  {
    group: "Company",
    items: [
      { to: "/shareholders", label: "Shareholders", icon: Users },
      { to: "/calendar", label: "Calendar", icon: CalendarDays },
      { to: "/documents", label: "Documents", icon: FileText },
    ],
  },
  {
    group: "Tools",
    items: [
      { to: "/import", label: "Excel Import", icon: Upload },
      { to: "/archive", label: "Archive", icon: Archive },
      { to: "/activity", label: "Activity log", icon: History, adminOnly: true },
      { to: "/formulas", label: "Formula Chamber", icon: Calculator, adminOnly: true },
      { to: "/commission", label: "Commission", icon: Percent },
      { to: "/settings", label: "Settings", icon: Settings },
    ],
  },
] as const;

function Layout() {
  const { data: session } = useSession();
  const roles = useMyRoles();
  const router = useRouter();
  const queryClient = useQueryClient();
  const userId = session?.user.id;

  // Claim any invitation for this (confirmed) email, then reload the roles it may have granted.
  useEffect(() => {
    if (!userId) return;
    void claimMyInvitations().then(() => queryClient.invalidateQueries({ queryKey: ["my-roles"] }));
  }, [userId, queryClient]);
  const [open, setOpen] = useState(false);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const user = session?.user;
  const myRoles = (roles.data ?? []).filter((r) => r.user_id === user?.id).map((r) => r.role);

  const signOut = async () => {
    const { error } = await authSignOut();
    if (error) {
      alert(error);
      return;
    }
    queryClient.clear();
    await router.navigate({ to: "/" });
  };

  const nav = (
    <nav className="flex flex-col gap-4">
      {NAV.map((g) => {
        const items = g.items.filter((n) => !("adminOnly" in n) || myRoles.includes("admin"));
        if (!items.length) return null;
        return (
          <div key={g.group || "home"} className="flex flex-col gap-0.5">
            {g.group && (
              <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/70">
                {g.group}
              </div>
            )}
            {items.map((n) => (
              <Link
                key={n.to}
                to={n.to}
                onClick={() => setOpen(false)}
                className="group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-all hover:translate-x-0.5 hover:bg-sidebar-accent hover:text-foreground"
                activeProps={{
                  className:
                    "!bg-primary !text-primary-foreground font-medium shadow-md shadow-primary/20 hover:!translate-x-0",
                }}
              >
                <n.icon className="size-4 shrink-0 transition-transform group-hover:scale-110" />{" "}
                {n.label}
              </Link>
            ))}
          </div>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar p-4 lg:flex">
        <Brand />
        <div className="no-scrollbar mt-6 flex-1 overflow-y-auto">{nav}</div>
      </aside>
      {open && (
        <div
          className="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm animate-in fade-in-0 lg:hidden"
          onClick={() => setOpen(false)}
        >
          <aside
            className="no-scrollbar h-full w-64 animate-in slide-in-from-left duration-300 overflow-y-auto border-r border-sidebar-border bg-sidebar p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <Brand />
            <div className="mt-6">{nav}</div>
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border bg-background/90 px-4 py-3 backdrop-blur">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setOpen(true)}
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </Button>
          <div className="min-w-0 flex-1">
            <GlobalSearch />
          </div>
          <div className="flex items-center gap-2">
            {user?.image ? (
              <img src={user.image} alt="" className="size-8 rounded-full" />
            ) : (
              <div className="grid size-8 place-items-center rounded-full bg-secondary text-xs font-semibold">
                {(user?.name ?? user?.email ?? "?").slice(0, 1).toUpperCase()}
              </div>
            )}
            <span className="hidden max-w-40 truncate text-sm md:block">
              {user?.name ?? user?.email}
            </span>
            <ChangePasswordDialog />
            <Button variant="ghost" size="sm" onClick={signOut}>
              <LogOut className="size-4" /> Sign out
            </Button>
          </div>
        </header>
        <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 overflow-x-clip p-4 md:p-8">
          {roles.isLoading ? (
            <p className="text-muted-foreground">Loading…</p>
          ) : myRoles.length === 0 ? (
            <div className="mx-auto mt-20 max-w-lg rounded-xl border border-border bg-card p-8 text-center">
              <h1 className="text-xl font-semibold">Access pending</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                You're signed in, but an admin hasn't given this account access yet. Ask the admin
                to invite your email in Settings → Team.
              </p>
              <p className="mt-4 break-all text-xs text-muted-foreground">
                Your account ID: {user?.id}
              </p>
            </div>
          ) : (
            <div
              key={pathname}
              className="animate-in fade-in-0 slide-in-from-bottom-1 duration-300"
            >
              <Outlet />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function Brand() {
  return (
    <Link to="/dashboard" className="flex items-center gap-2 px-2">
      <img src="/logo.png" alt="Edgy Outfit" className="h-9 w-auto" />
    </Link>
  );
}
