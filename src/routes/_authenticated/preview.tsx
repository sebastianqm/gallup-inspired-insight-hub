import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Check, Monitor, Smartphone, Tablet, X } from "lucide-react";
import { PageTitle, Panel } from "@/components/hu/kit";
import { Button } from "@/components/ui/button";
import { MODULES, hasAccess } from "@/lib/access.rules";
import { PERSONAS, DEMO_ORG, type PreviewRole } from "@/lib/preview-fixtures";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/preview")({
  head: () => ({ meta: [
    { title: "User Preview — HuddleUp Developer Console" },
    { name: "description", content: "Preview HuddleUp as a Manager, Employee or Admin with synthetic, read-only data." },
    { property: "og:title", content: "User Preview — HuddleUp" },
    { property: "og:description", content: "Role-based, read-only preview of HuddleUp." },
  ] }),
  component: Preview,
});

const SIZES = [
  { id: "desktop", label: "Desktop", w: 1280, icon: Monitor },
  { id: "tablet", label: "Tablet", w: 820, icon: Tablet },
  { id: "mobile", label: "Mobile", w: 390, icon: Smartphone },
] as const;
const ROLES: PreviewRole[] = ["manager", "employee", "hr"];

function Preview() {
  const [role, setRole] = useState<PreviewRole | null>(null);
  const [size, setSize] = useState<(typeof SIZES)[number]["id"]>("desktop");
  const nav = useNavigate();
  const w = SIZES.find(s => s.id === size)!.w;
  const mods = MODULES.filter(m => !m.devOnly);

  if (role) return (
    <div className="space-y-3">
      <div className="sticky top-16 z-10 flex flex-wrap items-center gap-3 rounded-2xl bg-warning-soft px-4 py-2 text-sm font-semibold">
        <span>PREVIEW MODE | Viewing as: {PERSONAS[role].label}</span>
        <span className="text-xs font-normal">{PERSONAS[role].name} · {DEMO_ORG} · synthetic, read-only</span>
        <div className="ml-auto flex gap-1">
          {ROLES.map(r => <Button key={r} size="sm" variant={r === role ? "default" : "outline"} onClick={() => setRole(r)}>{PERSONAS[r].label}</Button>)}
          {SIZES.map(s => <Button key={s.id} size="icon" variant={s.id === size ? "default" : "outline"} aria-label={s.label} onClick={() => setSize(s.id)}><s.icon /></Button>)}
          <Button size="sm" variant="destructive" onClick={() => { setRole(null); }}><X /> Exit Preview</Button>
        </div>
      </div>
      <div className="overflow-auto rounded-2xl border bg-muted p-3">
        <iframe key={role} title={`Preview as ${PERSONAS[role].label}`} src={`/preview-app?role=${role}`} sandbox="allow-scripts allow-same-origin" className="mx-auto block h-[760px] rounded-xl border bg-background shadow" style={{ width: w, maxWidth: "none" }} />
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageTitle title="User Preview" sub="See the app the way each role sees it, with synthetic demo data. Nothing you click changes real data." right={<Button variant="outline" onClick={() => nav({ to: "/customize" })}>App Customization</Button>} />
      <div className="grid gap-4 md:grid-cols-3">
        {ROLES.map(r => (
          <Panel key={r} className="space-y-2">
            <div className="text-xs font-semibold text-muted-foreground">{PERSONAS[r].label}</div>
            <div className="font-display text-xl font-bold">{PERSONAS[r].name}</div>
            <div className="text-sm text-muted-foreground">{PERSONAS[r].title}</div>
            <Button className="w-full" onClick={() => setRole(r)}>Preview as {PERSONAS[r].label}</Button>
          </Panel>
        ))}
      </div>
      <Panel className="overflow-x-auto">
        <div className="mb-3 font-semibold">What each role can see</div>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-muted-foreground"><th className="py-1">Page</th>{ROLES.map(r => <th key={r} className="text-center">{PERSONAS[r].label}</th>)}</tr></thead>
          <tbody>{mods.map(m => (
            <tr key={m.id} className="border-t"><td className="py-2">{m.label}</td>{ROLES.map(r => <td key={r} className="text-center">{hasAccess(r, `module:${m.id}`) ? <Check className="mx-auto size-4 text-success" aria-label="Visible" /> : <span className={cn("text-muted-foreground")} aria-label="Hidden">—</span>}</td>)}</tr>
          ))}</tbody>
        </table>
        <p className="mt-2 text-xs text-muted-foreground">Based on default role permissions. Per-user overrides are managed in User management. Admin maps to the HR role.</p>
      </Panel>
    </div>
  );
}
