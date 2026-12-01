import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from "recharts";
import { AlertTriangle, CheckCircle2, Eye } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmt, signed } from "@/components/hu/kit";
import { HelpLabel } from "@/components/hu/Hint";
import { pyramidLevels, pyramidPriority, itemHealth, type ItemScore, type LevelHealth } from "@/lib/pyramid.rules";

const HEALTH: Record<LevelHealth, { text: string; cls: string; chip: string }> = {
  crack: { text: "Needs attention", cls: "bg-peach text-peach-foreground", chip: "bg-peach text-peach-foreground" },
  watch: { text: "Steady", cls: "bg-sun text-sun-foreground", chip: "bg-sun text-sun-foreground" },
  strong: { text: "Strong", cls: "bg-mint text-mint-foreground", chip: "bg-mint text-mint-foreground" },
  unknown: { text: "No data", cls: "bg-muted text-muted-foreground", chip: "bg-muted text-muted-foreground" },
};
const ICON = { crack: AlertTriangle, watch: Eye, strong: CheckCircle2, unknown: Eye } as const;

export function GallupPyramid({ scores, label, selected, onSelect }: { scores: ItemScore[]; label: (id: string) => string; selected: string | null; onSelect: (id: string) => void }) {
  const levels = pyramidLevels(scores);
  const pri = pyramidPriority(scores);
  const top = [...levels].reverse(); // growth at the top
  const widths = ["58%", "72%", "86%", "100%"];
  return (
    <div className="space-y-2" data-testid="gallup-pyramid">
      {top.map((l, i) => {
        const Icon = ICON[l.health];
        const isPri = pri?.level === l.key;
        return (
          <div key={l.key} className="mx-auto" style={{ width: widths[i] }}>
            <div className={cn("rounded-2xl border p-3 transition", HEALTH[l.health].cls, isPri && "ring-2 ring-primary")}>
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-bold"><Icon className="size-4 shrink-0" /><span className="truncate">{4 - i}. {l.name}</span></div>
                  <div className="truncate text-xs opacity-80">"{l.question}"</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-display text-xl font-bold tabular-nums">{fmt(l.mean, 2)}</div>
                  <div className="text-[11px] font-semibold opacity-80">{isPri ? "Start here" : HEALTH[l.health].text}</div>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                {l.ids.map((id) => {
                  const sc = scores.find((s) => s.id === id);
                  const h = sc ? itemHealth(sc) : "unknown";
                  return (
                    <button key={id} type="button" onClick={() => onSelect(id)} title={label(id)} aria-label={`${id} ${label(id)}`}
                      className={cn("rounded-full border border-card/60 px-2.5 py-1 text-xs font-bold tabular-nums shadow-sm transition hover:-translate-y-0.5", HEALTH[h].chip, "bg-card text-foreground", selected === id && "ring-2 ring-primary")}>
                      <span className={cn("mr-1 inline-block size-2 rounded-full", h === "crack" ? "bg-destructive" : h === "strong" ? "bg-success" : h === "watch" ? "bg-sun-foreground" : "bg-muted-foreground")} />
                      {id} · {sc ? fmt(sc.team, 1) : "—"}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
      <p className="pt-1 text-center text-xs text-muted-foreground">Build from the bottom up: fix the foundation before the levels above.</p>
    </div>
  );
}

export function PyramidDiagnosis({ scores, label }: { scores: ItemScore[]; label: (id: string) => string }) {
  const pri = pyramidPriority(scores);
  if (!pri) return null;
  const lvl = pyramidLevels(scores).find((l) => l.key === pri.level)!;
  return (
    <p className="text-sm text-foreground">
      {pri.reason === "lower_half_first"
        ? <>Start with the first six elements: <b>{pri.item} · {label(pri.item)}</b> is the lowest there ({lvl.name}). The levels above rest on it.</>
        : <>The first six elements are all 4.0 or higher. Your lowest element overall is <b>{pri.item} · {label(pri.item)}</b>.</>}
    </p>
  );
}

export function TeamShape({ scores, selected }: { scores: ItemScore[]; selected: string | null }) {
  const data = scores.map((s) => ({ item: s.id, team: s.team, company: s.company }));
  const sel = scores.find((s) => s.id === selected);
  return (
    <div>
      <div className="h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data} outerRadius="75%">
            <PolarGrid stroke="var(--border)" />
            <PolarAngleAxis dataKey="item" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
            <PolarRadiusAxis domain={[1, 5]} tick={false} axisLine={false} />
            <Radar name="Company" dataKey="company" stroke="var(--muted-foreground)" fill="var(--muted-foreground)" fillOpacity={0.12} />
            <Radar name="Your team" dataKey="team" stroke="var(--primary)" fill="var(--primary)" fillOpacity={0.35} />
            <Tooltip formatter={(v) => (typeof v === "number" ? v.toFixed(2) : "—")} />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-primary" />Your team</span>
        <span className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-muted-foreground/50" />Company</span>
      </div>
      {sel && (
        <div className="mt-3 rounded-xl bg-muted px-3 py-2 text-center text-sm">
          <HelpLabel help="Your team's baseline score minus the company average for this element.">{sel.id}</HelpLabel>{" "}
          <b className="tabular-nums">{fmt(sel.team, 2)}</b>{sel.company != null && <> vs company {fmt(sel.company, 2)} <span className={cn("font-bold", sel.team - sel.company >= 0 ? "text-success" : "text-destructive")}>({signed(sel.team - sel.company)})</span></>}
        </div>
      )}
    </div>
  );
}
