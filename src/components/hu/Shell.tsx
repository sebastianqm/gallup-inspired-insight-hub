import { useState, type ReactNode } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Boxes, ClipboardCheck, Home, LineChart, MessageCircle, MessagesSquare, ScrollText, X } from "lucide-react";
import { useApp, type Role } from "@/lib/app-state";
import { teamsQ } from "@/lib/queries";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { ChatPanel } from "./ChatPanel";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "Manager Home", icon: Home, roles: ["Manager", "HR Leader", "Auditor"] },
  { to: "/insights", label: "Insight Explorer", icon: BarChart3, roles: ["Manager", "Auditor"] },
  { to: "/builder", label: "Block Sequence Builder", icon: Boxes, roles: ["Manager", "Auditor"] },
  { to: "/coach", label: "Conversation Coach", icon: MessagesSquare, roles: ["Manager"] },
  { to: "/followup", label: "Follow-up and Learning", icon: LineChart, roles: ["Manager", "HR Leader", "Auditor"] },
  { to: "/audit", label: "Audit Trace", icon: ScrollText, roles: ["Auditor"] },
  { to: "/tests", label: "System Checks", icon: ClipboardCheck, roles: ["Auditor"] },
] as const;

export function Shell({ children }: { children: ReactNode }) {
  const { teamId, setTeamId, role, setRole } = useApp();
  const { data: teams } = useQuery(teamsQ);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [chatOpen, setChatOpen] = useState(false);
  const items = NAV.filter((n) => (n.roles as readonly string[]).includes(role));

  return (
    <div className="min-h-screen md:flex">
      <aside className="bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col md:p-5">
        <div className="flex items-center gap-2.5 px-4 pt-4 md:px-0 md:pt-0">
          <span className="grid size-9 place-items-center rounded-lg bg-sidebar-primary font-bold text-sidebar-primary-foreground">H</span>
          <div>
            <div className="text-lg font-bold leading-none text-sidebar-primary">HuddleUp</div>
            <div className="text-[11px] text-sidebar-foreground/70">AI Action Block Engine</div>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto p-3 md:mt-8 md:flex-col md:p-0">
          {items.map((i) => {
            const active = i.to === "/" ? path === "/" : path.startsWith(i.to);
            return (
              <Link key={i.to} to={i.to} className={cn("flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition", active ? "bg-sidebar-primary text-sidebar-primary-foreground" : "hover:bg-sidebar-accent")}>
                <i.icon className="size-4" /> {i.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto hidden rounded-lg bg-sidebar-accent p-3 text-xs leading-relaxed md:block">
          The AI never invents an action. Every block comes from the approved library.
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 border-b bg-background/95 px-4 py-3 backdrop-blur sm:px-8">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">Team</span>
            <Select value={teamId} onValueChange={setTeamId} disabled={role === "HR Leader"}>
              <SelectTrigger className="h-9 w-56"><SelectValue /></SelectTrigger>
              <SelectContent>
                {teams?.map((t) => <SelectItem key={t.team_id} value={t.team_id}>{t.name} · {t.function}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground">Role</span>
            <Select value={role} onValueChange={(v) => setRole(v as Role)}>
              <SelectTrigger className="h-9 w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(["Manager", "HR Leader", "Auditor"] as Role[]).map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {role === "HR Leader" && <span className="text-xs text-muted-foreground">HR Leaders see aggregates across teams only.</span>}
        </header>

        <main className="flex-1 px-4 py-8 sm:px-8">
          <div className="mx-auto max-w-6xl">{children}</div>
        </main>
        <footer className="border-t px-4 py-4 text-center text-xs text-muted-foreground sm:px-8">
          Synthetic demo data. Not Gallup data.
        </footer>
      </div>

      {path !== "/coach" && (
        <>
          {chatOpen && (
            <div className="fixed bottom-24 right-4 z-40 flex h-[560px] max-h-[75vh] w-[min(420px,calc(100vw-2rem))] flex-col rounded-xl border bg-background p-4 shadow-[var(--shadow-card)]">
              <div className="mb-2 flex items-center justify-between">
                <div className="font-semibold text-primary">HuddleUp assistant</div>
                <Button variant="ghost" size="icon" onClick={() => setChatOpen(false)} aria-label="Close chat"><X /></Button>
              </div>
              <ChatPanel className="flex-1" />
            </div>
          )}
          <Button onClick={() => setChatOpen((o) => !o)} size="lg" className="fixed bottom-6 right-6 z-40 rounded-full shadow-[var(--shadow-card)]" aria-label="Open chat">
            <MessageCircle /> Ask HuddleUp
          </Button>
        </>
      )}
    </div>
  );
}
