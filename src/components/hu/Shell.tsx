import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Search, BarChart3, Boxes, ClipboardCheck, Home, LineChart, LogOut, MessageCircle, MessagesSquare, X, Users, DollarSign, Bot, Route as RouteIcon, Palette, Eye, Share2, Building2 } from "lucide-react";
import { moduleFromPath, MODULES, type ManagedRole } from "@/lib/access.rules";
import { menuForRole, landingPath } from "@/lib/navigation.rules";
import { recordJourney } from "@/lib/admin.functions";
import { useApp } from "@/lib/app-state";
import { teamsQ } from "@/lib/queries";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ChatPanel } from "./ChatPanel";
import { AnalystPortrait } from "./AnalystPortrait";
import { CoachPortrait } from "./CoachPortrait";
import { cn } from "@/lib/utils";
import plant from "@/assets/home/sidebar-plant.svg";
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

const MODULE_ICONS: Record<string, typeof Home> = {
  home: Home, org: Building2, insights: BarChart3, builder: Boxes, coach: MessagesSquare, followup: LineChart,
  tests: ClipboardCheck, audit: Search, admin: Users, journey: RouteIcon, network: Share2, library: Boxes,
  financial: DollarSign, hrplans: ClipboardCheck, myplan: ClipboardCheck, agents: Bot, customize: Palette, preview: Eye,
};

export function Shell({ children }: { children: ReactNode }) {
  const { teamId, fullName, email, role, sessionId, canAccess, accessMap, accessEnabled } = useApp();
  const isDev = role === "Developer";
  const isHr = role === "HR";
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
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => { setCollapsed(document.documentElement.hasAttribute("data-nav-collapsed")); }, []);
  const toggleNav = () => {
    const next = !collapsed;
    document.documentElement.toggleAttribute("data-nav-collapsed", next);
    try { localStorage.setItem("huddleup-nav-collapsed", next ? "1" : "0"); } catch { /* private mode */ }
    setCollapsed(next);
  };
  // Pages can pin things just under the sticky header.
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => document.documentElement.style.setProperty("--hu-header-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const copy = useCopy();
  const logo = useBrandImage("logo");
  const { previewing, config } = useAppConfig();
  const navKey: Record<string, string> = { "/": "nav.home", "/insights": "nav.insights", "/builder": "nav.builder", "/coach": "nav.coach", "/followup": "nav.followup", "/my-plan": "nav.myplan" };
  const qc = useQueryClient();
  const navigate = useNavigate();
  const roleKey = role.toLowerCase() as ManagedRole;
  const groups = menuForRole(roleKey, config.navigation, accessMap, accessEnabled);
  const module = moduleFromPath(path);
  const devBlocked = !module || !canAccess(`module:${module}`);
  const landing = landingPath(roleKey, config.navigation, accessMap, accessEnabled);
  useEffect(() => {
    if (devBlocked) void navigate({ to: landing, replace: true });
  }, [devBlocked, navigate, landing]);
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
    try { Object.keys(localStorage).filter(k => k.startsWith("huddleup-chat:")).forEach(k => localStorage.removeItem(k)); const s = JSON.parse(localStorage.getItem("huddleup") ?? "{}"); localStorage.setItem("huddleup", JSON.stringify({ ...s, sessionId: undefined })); } catch { /* ignore */ }
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen md:flex">
      <aside className="bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:overflow-hidden md:p-5 md:transition-[width,padding] md:duration-[250ms] md:ease-out md:navc:w-[76px] md:navc:px-3">
        <div className="flex items-center gap-2.5 px-4 pt-4 md:px-0 md:pt-0 md:navc:justify-center">
          {logo ? <img src={logo.src} alt={logo.alt} className="size-9 shrink-0 rounded-xl object-contain" /> : <HuddleMark />}
          <div className="min-w-0 md:navc:hidden">
            <div className="font-display text-xl font-bold leading-none">{copy("app.name")}</div>
            <div className="text-[11px] text-sidebar-foreground/70">{copy("app.subtitle")}</div>
          </div>
        </div>
        <button type="button" onClick={toggleNav} aria-label={collapsed ? "Expand menu" : "Collapse menu"} aria-expanded={!collapsed} className="mt-6 hidden items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-sidebar-foreground/70 transition hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring md:flex md:navc:justify-center md:navc:px-0">
          <ChevronLeft className="size-4 shrink-0 transition-transform duration-[250ms] navc:rotate-180" /><span className="whitespace-nowrap md:navc:hidden">Collapse menu</span>
        </button>
        <nav className="flex gap-1 overflow-x-auto p-3 md:mt-4 md:flex-col md:gap-4 md:min-h-0 md:overflow-y-auto md:p-0">
          {groups.map((gr) => (
            <div key={gr.id} className="flex gap-1 md:flex-col">
              {groups.length > 1 && <div className="hidden px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-sidebar-foreground/50 md:block md:navc:hidden!">{gr.title}</div>}
              {gr.modules.map((id) => {
                const mod = MODULES.find((m) => m.id === id)!;
                const Icon = MODULE_ICONS[id] ?? Home;
                const active = mod.path === "/" ? path === "/" : path.startsWith(mod.path);
                const label = isHr && id === "home" ? "Organization overview" : navKey[mod.path] ? copy(navKey[mod.path]!) : mod.label;
                return (
                  <Hint key={id} text={`${id === "coach" ? "AI coach" : label}. ${navHelp[mod.path] ?? ""}`.trim()}><Link to={mod.path} aria-label={id === "coach" ? undefined : label} aria-current={active ? "page" : undefined} className={cn("flex shrink-0 items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 md:navc:justify-center md:navc:px-0 md:navc:[&_span_span]:hidden text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring", active ? "bg-sidebar-primary text-sidebar-primary-foreground" : "text-sidebar-foreground/85 hover:bg-sidebar-accent")}>
                    {id === "coach" ? <CoachPortrait className="size-4" /> : <><Icon className="size-4 shrink-0" /><span className="md:navc:hidden">{label}</span></>}
                  </Link></Hint>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="mt-auto hidden shrink-0 pt-5 md:block md:navc:hidden!">
          <div className="flex items-center gap-2 rounded-2xl bg-sidebar-accent p-3">
            <img src={plant} alt="" className="size-16 shrink-0" />
            <div><p className="text-xs font-bold">Small steps, every week</p><p className="mt-1 text-[11px] text-sidebar-foreground/70">One short activity at a time.</p></div>
          </div>
          <div className="mt-3 border-t border-sidebar-border px-2 pt-3"><p className="text-xs font-semibold">{fullName}</p><p className="text-[10px] text-sidebar-foreground/70">{role}</p></div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {previewing && <div className="bg-warning-soft px-4 py-1.5 text-center text-xs font-semibold">Showing your unpublished draft in this browser only. Managers and employees still see the live version.</div>}
        <header ref={headerRef} className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b bg-background/80 px-4 py-3 backdrop-blur-xl sm:px-8">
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

        <main className="flex-1 px-4 py-10 sm:px-6 xl:px-10">
          {devBlocked ? <div className="text-center text-muted-foreground">No access to this module. Contact a developer.</div> : <div className="w-full animate-in fade-in slide-in-from-bottom-2 duration-300" key={path}>{children}</div>}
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
                <div className="flex items-center gap-2"><AnalystPortrait /><span className="font-display text-sm font-bold text-muted-foreground">Ask HuddleUp</span></div>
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
