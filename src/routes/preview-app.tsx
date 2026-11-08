import { createFileRoute } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { BarChart3, Bell, Boxes, ClipboardCheck, DollarSign, Home, LineChart, MessagesSquare, Users } from "lucide-react";
import { z } from "zod";
import { Panel, PageTitle, Pill, Meter, Stat, money } from "@/components/hu/kit";
import { Button } from "@/components/ui/button";
import { hasAccess } from "@/lib/access.rules";
import { useCopy } from "@/lib/app-config";
import { cn } from "@/lib/utils";
import { DEMO_BLOCKS, DEMO_FINANCIAL, DEMO_FOCUS, DEMO_ITEMS, DEMO_LIBRARY, DEMO_MEMBERS, DEMO_NOTIFICATIONS, DEMO_ORG, DEMO_PLANS, DEMO_TEAMS, PERSONAS, type PreviewRole } from "@/lib/preview-fixtures";

// Isolated, synthetic-only preview of each role. It never calls the backend and never uses a real session.
export const Route = createFileRoute("/preview-app")({
  validateSearch: z.object({ role: z.enum(["manager", "employee", "hr"]).catch("manager") }),
  head: () => ({ meta: [
    { title: "User Preview — HuddleUp synthetic demo" },
    { name: "description", content: "Read-only preview of HuddleUp with synthetic demo data." },
    { property: "og:title", content: "HuddleUp User Preview" },
    { property: "og:description", content: "Synthetic, read-only role preview." },
    { name: "robots", content: "noindex" },
  ] }),
  component: PreviewApp,
});

export const PREVIEW_PAGES = [
  { id: "home", label: "Home", icon: Home },
  { id: "insights", label: "Insight Explorer", icon: BarChart3 },
  { id: "builder", label: "Action Plan Builder", icon: Boxes },
  { id: "coach", label: "Conversation Coach", icon: MessagesSquare },
  { id: "followup", label: "Follow-up", icon: LineChart },
  { id: "myplan", label: "My team plan", icon: ClipboardCheck },
  { id: "library", label: "Block library", icon: Boxes },
  { id: "financial", label: "Financial impact", icon: DollarSign },
] as const;
export const pagesFor = (role: PreviewRole) => PREVIEW_PAGES.filter(p => hasAccess(role, `module:${p.id}`));

const blocked = () => toast.info("Disabled in preview: no real data changes.");
function W({ children }: { children: ReactNode }) { return <Button variant="outline" size="sm" onClick={blocked} help="Disabled in preview: no real data changes.">{children}</Button>; }

function PreviewApp() {
  const { role } = Route.useSearch();
  const copy = useCopy();
  const pages = pagesFor(role);
  const [page, setPage] = useState<string>(pages[0]?.id ?? "home");
  const cur = pages.some(p => p.id === page) ? page : pages[0]?.id;
  const p = PERSONAS[role];
  return (
    <div className="min-h-screen md:flex">
      <aside className="bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:p-5">
        <div className="px-4 pt-4 md:p-0"><div className="font-display text-xl font-bold">{copy("app.name")}</div><div className="text-[11px] opacity-70">{copy("app.subtitle")}</div></div>
        <nav className="flex gap-1 overflow-x-auto p-3 md:mt-6 md:flex-col md:p-0">
          {pages.map(i => (
            <button key={i.id} onClick={() => setPage(i.id)} className={cn("flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold", cur === i.id ? "bg-sidebar-primary text-sidebar-primary-foreground" : "hover:bg-sidebar-accent")}>
              <i.icon className="size-4" /> {copy(`nav.${i.id}`) || i.label}
            </button>))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-4 py-3 text-sm sm:px-8">
          <div><span className="font-semibold">{DEMO_ORG}</span> <Pill tone="warn">Synthetic</Pill></div>
          <div className="flex items-center gap-3"><div className="text-right text-xs"><div className="font-semibold">{p.name}</div><div className="text-muted-foreground">{p.title}</div></div><Bell className="size-4" aria-label="Notifications" /></div>
        </header>
        <main className="space-y-6 px-4 py-8 sm:px-8">
          {role !== "hr" && <p className="text-xs text-muted-foreground">Preview uses sample data. Real team history, including simulated history, is in Team plans.</p>}
          <Panel tone="lavender" className="text-xs"><b>Notifications · </b>{DEMO_NOTIFICATIONS[role].join(" · ")}</Panel>
          {cur === "home" && <HomeP name={p.name} />}
          {cur === "insights" && <InsightsP title={copy("insights.title")} />}
          {cur === "builder" && <BuilderP title={copy("builder.title")} />}
          {cur === "coach" && <CoachP title={copy("coach.title")} />}
          {cur === "followup" && <FollowP title={copy("followup.title")} />}
          {cur === "myplan" && <MyPlanP title={copy("myplan.title")} />}
          {cur === "library" && <LibraryP />}
          {cur === "financial" && <FinancialP />}
        </main>
      </div>
    </div>
  );
}

function Bars() {
  return <div className="space-y-2">{DEMO_ITEMS.map(i => (
    <div key={i.id} className="grid grid-cols-[1fr_120px_44px] items-center gap-3 text-xs sm:grid-cols-[240px_1fr_44px]">
      <span className="truncate">{i.id} {i.label}</span>
      <span className="relative h-2.5 rounded-full bg-muted"><span className={cn("absolute inset-y-0 left-0 rounded-full", i.team < i.company - 0.05 ? "bg-peach-foreground/70" : "bg-primary")} style={{ width: `${((i.team - 1) / 4) * 100}%` }} /><span className="absolute -top-0.5 h-3.5 w-0.5 bg-foreground/60" style={{ left: `${((i.company - 1) / 4) * 100}%` }} /></span>
      <b className="text-right">{i.team.toFixed(2)}</b>
    </div>))}</div>;
}
function HomeP({ name }: { name: string }) {
  return <>
    <PageTitle title={`Welcome back, ${name.split(" ")[0]}`} sub="Your team at a glance." />
    <div className="grid gap-3 sm:grid-cols-4"><Stat label="Engagement" value="3.78" /><Stat label="vs. company" value="+0.00" tone="flat" /><Stat label="Participation" value="73%" /><Stat label="Active plans" value="1" /></div>
    <Panel className="bg-primary text-primary-foreground"><div className="text-xs font-semibold opacity-80">Suggested priority</div><div className="font-display text-2xl font-bold">{DEMO_FOCUS.id} {DEMO_FOCUS.label} · 3.18</div><div className="mt-3"><W>Build a plan</W></div></Panel>
    <Panel><Bars /></Panel>
  </>;
}
function InsightsP({ title }: { title: string }) {
  return <><PageTitle title={title} sub="Team-level results only. Groups under 5 people stay hidden." /><Panel><Bars /></Panel>
    <Panel><div className="mb-2 text-sm font-semibold">{DEMO_FOCUS.id} trend</div><div className="flex items-end gap-4">{DEMO_FOCUS.trend.map(t => <div key={t.wave} className="text-center text-xs"><div className="mx-auto w-12 rounded-t bg-primary" style={{ height: (t.value - 1) * 40 }} /><b>{t.value}</b><div className="text-muted-foreground">{t.wave}</div></div>)}</div></Panel></>;
}
function BuilderP({ title }: { title: string }) {
  return <><PageTitle title={title} sub="Plan #2 · Q04 Recent recognition" right={<W>Save plan</W>} />
    <div className="space-y-2">{DEMO_BLOCKS.map((b, i) => <Panel key={b.id} className="flex items-center gap-3"><span className="grid size-8 place-items-center rounded-full bg-mint font-bold text-mint-foreground">{i + 1}</span><div className="flex-1"><b className="text-sm">{b.name}</b><div className="text-xs text-muted-foreground">{b.minutes} min</div></div><Pill tone={b.done ? "ok" : "soft"}>{b.done ? "Done" : "Next"}</Pill></Panel>)}</div>
    <div className="flex gap-2"><W>Propose a new block</W><W>Accept plan</W></div></>;
}
function CoachP({ title }: { title: string }) {
  return <><PageTitle title={title} sub="Plan #2 → Peer kudos board" />
    <Panel className="space-y-3 text-sm"><div className="max-w-md rounded-2xl bg-mint p-3">Start by naming one specific contribution from this week. Keep it short and about the work.</div><div className="ml-auto max-w-md rounded-2xl bg-primary p-3 text-primary-foreground">How do I open the huddle?</div>
      <div className="flex gap-2"><input disabled className="flex-1 rounded-md border bg-muted px-3 text-sm" placeholder="Chat is disabled in preview" /><W>Send</W></div></Panel></>;
}
function FollowP({ title }: { title: string }) {
  return <><PageTitle title={title} sub="Participation only. Never individual survey answers." />
    <Panel className="space-y-2">{DEMO_MEMBERS.map(m => <div key={m.name} className="grid grid-cols-[140px_1fr_40px] items-center gap-3 text-sm"><span>{m.name}</span><Meter value={m.done / m.total} /><span className="text-xs">{m.done}/{m.total}</span></div>)}</Panel><W>Record completion</W></>;
}
function MyPlanP({ title }: { title: string }) {
  return <><PageTitle title={title} sub="Your team works on these together." />
    {DEMO_BLOCKS.map(b => <Panel key={b.id} className="flex items-center justify-between"><div><b className="text-sm">{b.name}</b><div className="text-xs text-muted-foreground">{b.minutes} min</div></div>{b.done ? <Pill tone="ok">Done</Pill> : <W>Mark as done</W>}</Panel>)}</>;
}
function LibraryP() {
  return <><PageTitle title="Organization overview" sub="Teams, block library and settings for HuddleUp Demo Company." />
    <Panel className="overflow-x-auto"><div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Users className="size-4" /> Teams</div><table className="w-full text-sm"><tbody>{DEMO_TEAMS.map(t => <tr key={t.name} className="border-t"><td className="py-2">{t.name}</td><td>{t.manager}</td><td>{t.people} people</td><td>{t.mean == null ? <Pill>Hidden (n&lt;5)</Pill> : t.mean.toFixed(2)}</td><td>{t.plans} plans</td></tr>)}</tbody></table></Panel>
    <Panel className="overflow-x-auto"><div className="mb-2 flex items-center justify-between text-sm font-semibold">Block library <span className="text-xs font-normal">Capacity 18 / 20</span></div><table className="w-full text-sm"><tbody>{DEMO_LIBRARY.map(b => <tr key={b.id} className="border-t"><td className="py-2">{b.name}</td><td>{b.area}</td><td><Pill>{b.maturity}</Pill></td><td className="text-xs">{b.origin}</td><td className="text-xs">{b.delta == null ? `${b.obs} obs.` : `+${b.delta} · ${b.obs} obs.`}</td><td><W>Suspend</W></td></tr>)}</tbody></table></Panel>
    <div className="flex gap-2"><W>Change capacity</W><W>Import CSV</W></div></>;
}
function FinancialP() {
  return <><PageTitle title="Financial impact" sub="Estimates using published coefficients. Illustrative." />
    <div className="grid gap-3 sm:grid-cols-3"><Stat label="Estimated impact" value={money(DEMO_FINANCIAL.impact)} /><Stat label="Time invested" value={money(DEMO_FINANCIAL.cost)} /><Stat label="Net" value={money(DEMO_FINANCIAL.net)} tone="up" /></div><W>Recalculate</W></>;
}
