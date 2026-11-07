import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, BarChart3, Boxes, ClipboardCheck, Home, LineChart, LogOut, MessageCircle, MessagesSquare, X, Users, DollarSign, Bot, Route as RouteIcon, Palette, Eye, Share2, Building2 } from "lucide-react";
import { moduleFromPath } from "@/lib/access.rules";
import { recordJourney } from "@/lib/admin.functions";
import { useApp } from "@/lib/app-state";
import { teamsQ } from "@/lib/queries";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ChatPanel } from "./ChatPanel";
import { cn } from "@/lib/utils";
import { Hint } from "./Hint";
import { NotificationBell } from "./NotificationBell";
import { HuddleMark } from "./HuddleMark";
import { useCopy, useBrandImage, useAppConfig } from "@/lib/app-config";

const navHelp: Record<string, string> = {
  "/": "Review your team's results, choose a focus area and open your plans.",
  "/org": "See where every team and manager sits in the organization.",
  "/insights": "Explore team-level Q12 scores and changes across survey waves.",
  "/builder": "Review, arrange and schedule approved action blocks.",
  "/network": "Watch how blocks connect into plans over time.",
  "/coach": "Prepare, run and record a conversation for a selected block.",
  "/followup": "Record completed activities and review follow-up results.",
  "/tests": "Run live checks. Agent checks make AI calls and may consume credits.",
  "/audit": "Inspect the decisions and checks recorded for a trace.",
  "/admin": "Manage accounts, access permissions, usage and change history.",
  "/journey": "Follow recent navigation and agent activity with reported tokens and estimated costs.",
  "/my-plan": "See your team's action plan and mark the activities you have done.",
  "/library": "Manage blocks, pending reviews, capacity and permanent change history.",
  "/financial": "Review estimated financial impact, team inputs, block costs and coefficient history.",
  "/hr-plans": "Review team plans, connections, follow-up outcomes and escalations.",
  "/customize": "Edit app texts, colors and images; save drafts, preview, publish and restore versions.",
  "/preview": "See the app as a Manager, Employee or Admin using synthetic demo data. Read-only.",
  "/agents": "Manage versioned agent prompts, provider settings, your test history and portable packages.",
};

const NAV = [
  { to: "/", label: "Home", icon: Home },
  { to: "/org", label: "Organization", icon: Building2 },
  { to: "/insights", label: "Insight Explorer", icon: BarChart3 },
  { to: "/builder", label: "Action Plan Builder", icon: Boxes },
  { to: "/coach", label: "Conversation Coach", icon: MessagesSquare },
  { to: "/followup", label: "Follow-up", icon: LineChart },
  { to: "/tests", label: "System Checks", icon: ClipboardCheck },
] as const;
const DEV_NAV = [
  { to: "/tests", label: "System Checks", icon: ClipboardCheck },
  { to: "/audit", label: "Trace detail", icon: Search },
  { to: "/admin", label: "User management", icon: Users },
  { to: "/journey", label: "User journeys", icon: RouteIcon },
  { to: "/network", label: "Block Network", icon: Share2 },
  { to: "/library", label: "Block library", icon: Boxes },
  { to: "/financial", label: "Financial impact", icon: DollarSign },
  { to: "/hr-plans", label: "Team plans", icon: ClipboardCheck },
  { to: "/agents", label: "AI Agents Management", icon: Bot },
  { to: "/customize", label: "App Customization", icon: Palette },
  { to: "/preview", label: "User Preview", icon: Eye },
  { to: "/org", label: "Organization", icon: Building2 },
] as const;
const EMP_NAV = [
  { to: "/my-plan", label: "My team plan", icon: ClipboardCheck },
] as const;
const HR_NAV = [
  { to: "/hr-plans", label: "Team plans", icon: ClipboardCheck },
  { to: "/library", label: "Block library", icon: Boxes },
  { to: "/financial", label: "Financial impact", icon: DollarSign },
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const { teamId, fullName, email, role, sessionId, canAccess } = useApp();
  const isDev = role === "Developer";
  const isHr = role === "HR";
  const isEmp = role === "Employee";
  const { data: teams } = useQuery(teamsQ);
  const team = teams?.find((t) => t.team_id === teamId);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [chatOpen, setChatOpen] = useState(false);
  const [ask, setAsk] = useState<{ q: string; n: number } | null>(null);
  useEffect(() => {
    const h = (e: Event) => { setAsk({ q: (e as CustomEvent<string>).detail, n: Date.now() }); setChatOpen(true); };
    window.addEventListener("hu:ask", h);
    return () => window.removeEventListener("hu:ask", h);
  }, []);
  const copy = useCopy();
  const logo = useBrandImage("logo");
  const { previewing } = useAppConfig();
  const navKey: Record<string, string> = { "/": "nav.home", "/insights": "nav.insights", "/builder": "nav.builder", "/coach": "nav.coach", "/followup": "nav.followup", "/my-plan": "nav.myplan" };
  const qc = useQueryClient();
  const navigate = useNavigate();
  const items = (isDev ? DEV_NAV : isHr ? HR_NAV : isEmp ? EMP_NAV : NAV).filter(i => canAccess(`module:${moduleFromPath(i.to)}`));
  const module = moduleFromPath(path);
  const devBlocked = !module || !canAccess(`module:${module}`);
  useEffect(() => {
    if (devBlocked && items[0]) void navigate({ to: items[0].to, replace: true });
  }, [devBlocked, navigate, items[0]?.to]);
  useEffect(() => {
    if (!module || devBlocked || sessionId === "ssr") return;
    const visit = { sessionId, module, kind: "module_view" as const };
    void recordJourney({ data: visit }).catch(() => undefined);
    const timer = setInterval(() => { void recordJourney({ data: { ...visit, kind: "heartbeat" } }).catch(() => { void qc.invalidateQueries({ queryKey: ["me"] }); }); }, 30000);
    return () => clearInterval(timer);
  }, [module, devBlocked, sessionId, qc]);
  async function signOut() {
    if (module) await recordJourney({ data: { sessionId, module, kind: "sign_out" } }).catch(() => undefined);
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen md:flex">
      <aside className="bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:p-5">
        <div className="flex items-center gap-2.5 px-4 pt-4 md:px-0 md:pt-0">
          {logo ? <img src={logo.src} alt={logo.alt} className="size-9 rounded-xl object-contain" /> : <HuddleMark />}
          <div>
            <div className="font-display text-xl font-bold leading-none">{copy("app.name")}</div>
            <div className="text-[11px] text-sidebar-foreground/70">{copy("app.subtitle")}</div>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto p-3 md:mt-8 md:flex-col md:p-0">
          {items.map((i) => {
            const active = i.to === "/" ? path === "/" : path.startsWith(i.to);
            return (
              <Hint key={i.to} text={navHelp[i.to] ?? i.label}><Link to={i.to} aria-current={active ? "page" : undefined} className={cn("flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring", active ? "bg-sidebar-primary text-sidebar-primary-foreground" : "text-sidebar-foreground/85 hover:bg-sidebar-accent")}>
                <i.icon className="size-4" /> {navKey[i.to] ? copy(navKey[i.to]!) : i.label}
              </Link></Hint>
            );
          })}
        </nav>
        <div className="mt-auto hidden rounded-2xl bg-sidebar-accent p-4 text-xs leading-relaxed md:block">
          {copy("app.sidebar_note")}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {previewing && <div className="bg-warning-soft px-4 py-1.5 text-center text-xs font-semibold">Showing your unpublished draft in this browser only. Managers and employees still see the live version.</div>}
        <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b bg-background/80 px-4 py-3 backdrop-blur-xl sm:px-8">
          <div className="text-sm">
            {isDev ? (
              <span className="font-semibold">Developer workspace</span>
            ) : isHr ? (
              <span className="font-semibold">HR workspace</span>
            ) : (
              <>
                <span className="text-xs font-semibold text-muted-foreground">Your team </span>
                <span className="font-semibold">{team?.name ?? teamId}</span>
                {team && <span className="text-muted-foreground"> · {team.function}</span>}
              </>
            )}
          </div>
          <div className="flex items-center gap-3">
            <div className="text-right text-xs leading-tight">
              <div className="font-semibold">{fullName}</div>
              <div className="text-muted-foreground">{role} · {email}</div>
            </div>
            <Button help="End your current session and return to sign in." variant="ghost" size="sm" onClick={signOut}><LogOut /> Sign out</Button>
            <NotificationBell />
          </div>
        </header>

        <main className="flex-1 px-4 py-10 sm:px-10">
          {devBlocked ? <div className="text-center text-muted-foreground">No access to this module. Contact a developer.</div> : <div className="mx-auto max-w-6xl animate-in fade-in slide-in-from-bottom-2 duration-300" key={path}>{children}</div>}
        </main>
        <footer className="border-t px-4 py-4 text-center text-xs text-muted-foreground sm:px-8">
          {copy("app.footer")}
        </footer>
      </div>

      {path !== "/coach" && !isDev && !isHr && canAccess("agent:orchestrator") && (
        <>
          {chatOpen && (
            <div className="fixed bottom-24 right-4 z-40 flex h-[560px] max-h-[75vh] w-[min(420px,calc(100vw-2rem))] flex-col rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]">
              <div className="mb-2 flex items-center justify-between">
                <div className="font-display font-bold">HuddleUp copilot</div>
                <Button variant="ghost" size="icon" onClick={() => setChatOpen(false)} aria-label="Close chat"><X /></Button>
              </div>
              <ChatPanel key={ask?.n ?? 0} className="flex-1" {...(ask ? { initial: ask.q } : {})} />
            </div>
          )}
          <Button help={chatOpen ? "Close the copilot panel." : "Ask about team results, approved evidence or how to run a block."} onClick={() => setChatOpen((o) => !o)} size="lg" className="fixed bottom-6 right-6 z-40 rounded-full shadow-[var(--shadow-card)]" aria-label={chatOpen ? "Close chat" : "Open chat"}>
            <MessageCircle /> Ask HuddleUp
          </Button>
        </>
      )}
    </div>
  );
}
