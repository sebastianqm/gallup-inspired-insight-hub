import { useEffect, useRef, useState, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { Hint } from "@/components/hu/Hint";
import { fmt, signed } from "@/components/hu/kit";
import { direction, type BenchKey, type CompareKey, type RangeKey } from "@/lib/timeframe.rules";
import { useHomeFilters } from "./HomeFilters";
import { KPI_ICONS, TONES } from "./HomeVisuals";
import type { TimeframeModel } from "./useTimeframe";

type Opt<K extends string> = { key: K; label: string; available: boolean; reason: string | null };

function Segmented<K extends string>({ name, options, value, onChange, compact }: { name: string; options: Opt<K>[]; value: K; onChange: (k: K) => void; compact?: boolean }) {
  return (
    <div role="group" aria-label={name} className={cn("flex w-full gap-0.5 rounded-2xl bg-muted p-1", compact && "w-auto shrink-0 rounded-full p-0.5")}>
      {options.map((o) => {
        const btn = (
          <button key={o.key} type="button" aria-pressed={value === o.key} disabled={!o.available} onClick={() => onChange(o.key)}
            className={cn("min-w-0 rounded-xl font-semibold leading-tight", compact ? "flex-none" : "flex-1", " transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40",
              compact ? "whitespace-nowrap rounded-full px-2 py-1 text-[11px]" : "px-1.5 py-2 text-[13px]",
              value === o.key ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-card hover:text-foreground")}>
            {o.label}
          </button>
        );
        return o.available ? btn : <Hint key={o.key} text={o.reason ?? "Not available"}><span tabIndex={0} className={cn("flex min-w-0", compact ? "flex-none" : "flex-1")}>{btn}</span></Hint>;
      })}
    </div>
  );
}

export function SurveyStrip({ m, mini }: { m: TimeframeModel; mini?: boolean }) {
  return (
    <div className={cn("flex items-end gap-[3px]", mini ? "h-4 w-24" : "h-14 w-full")} aria-label={`Last ${m.cells.length} surveys`} role="img">
      {m.cells.map((c) => (
        <div key={c.id} className="relative flex h-full flex-1 flex-col justify-end" title={`${c.label}${c.plans.length ? ` · Plan #${c.plans.join(", #")} accepted` : ""}`}>
          {!mini && c.plans.length > 0 && (
            <span className="absolute -top-0.5 right-0 whitespace-nowrap rounded-full bg-lavender px-1.5 text-[10px] font-bold text-lavender-foreground">Plan #{c.plans.join(", #")}</span>
          )}
          {c.plans.length > 0 && <span className={cn("mx-auto mb-0.5 rounded-full bg-lavender-foreground", mini ? "size-1" : "size-1.5")} aria-hidden />}
          <div className={cn("w-full rounded-sm", mini ? "h-2.5" : "h-6",
            c.state === "view" ? "bg-primary" : c.state === "compare" ? "border border-dashed border-muted-foreground/60 bg-muted-foreground/15" : "bg-muted")} />
        </div>
      ))}
    </div>
  );
}

function useControls(m: TimeframeModel, short: boolean) {
  const f = useHomeFilters();
  const range: Opt<RangeKey>[] = m.rangeOptions.map((r) => ({ key: r.key, label: short ? r.short : r.label, available: r.available, reason: r.reason }));
  const compare: Opt<CompareKey>[] = m.compareOptions.map((c) => ({ key: c.key, label: short ? c.short : c.label, available: c.win.available, reason: c.win.reason }));
  const bench: Opt<BenchKey>[] = m.benchOptions.map((b) => ({ key: b.key, label: short ? b.short : b.key === "function" ? b.label : b.key === "company" ? "Company" : "Off", available: b.available, reason: b.reason }));
  return { f, range, compare, bench };
}

export function TimeFrameCard({ m, cardRef }: { m: TimeframeModel; cardRef: RefObject<HTMLElement | null> }) {
  const { f, range, compare, bench } = useControls(m, false);
  const cols = [
    { eyebrow: "Viewing", big: m.view.span, note: `${m.view.ids.length} survey${m.view.ids.length === 1 ? "" : "s"} averaged`, control: <Segmented name="Time frame" options={range} value={f.range} onChange={f.setRange} /> },
    { eyebrow: "Compared with", big: m.cmp.span, note: m.cmp.available ? m.cmpOpt.note : m.cmp.reason ?? "", control: <Segmented name="Compare with" options={compare} value={m.cmpOpt.key} onChange={f.setCompare} /> },
    { eyebrow: "Benchmark", big: m.bench.label, note: m.bench.key === "company" ? "All teams, same surveys" : m.bench.key === "function" ? "Teams in the same function, same surveys" : "No benchmark line", control: <Segmented name="Benchmark" options={bench} value={m.bench.key} onChange={f.setBench} /> },
  ];
  return (
    <section ref={cardRef} aria-label="Time frame" className="rounded-3xl border bg-card p-6 shadow-[var(--shadow-card)]">
      <div className="grid gap-6 lg:grid-cols-3">
        {cols.map((c) => (
          <div key={c.eyebrow} className="flex min-w-0 flex-col gap-2">
            <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{c.eyebrow}</div>
            <div className="font-display text-2xl font-bold leading-tight text-foreground">{c.big}</div>
            <div className="text-sm text-muted-foreground">{c.note}</div>
            <div className="mt-auto pt-2">{c.control}</div>
          </div>
        ))}
      </div>
      <div className="mt-6">
        <div className="mb-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="font-semibold text-foreground">Last {m.cells.length} surveys</span>
          <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm bg-primary" />Viewing</span>
          <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm border border-dashed border-muted-foreground/60" />Compared</span>
          <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-full bg-lavender-foreground" />Plan accepted</span>
        </div>
        <div className="pt-4"><SurveyStrip m={m} /></div>
        <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{m.cells[0]?.label}</span><span>{m.cells.at(-1)?.label}</span></div>
      </div>
      <p className="mt-4 text-sm text-muted-foreground" data-testid="timeframe-summary">
        Every number below uses <b className="text-foreground">{m.view.label}</b>.{" "}
        {m.cmp.available ? <>Every change compares it with <b className="text-foreground">{m.cmp.label}</b>.</> : <>No comparison is available for this window.</>}{" "}
        {m.benchOn ? <>The benchmark line is <b className="text-foreground">{m.bench.label}</b> for the same surveys.</> : <>The benchmark is off.</>}
      </p>
    </section>
  );
}

/** Compact copy of the time frame controls, pinned under the header while the big card is out of view. */
export function StickyFilterBar({ m, cardRef }: { m: TimeframeModel; cardRef: RefObject<HTMLElement | null> }) {
  const { f, range, compare, bench } = useControls(m, true);
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    // The part of the card under the sticky header counts as out of view.
    const headerH = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--hu-header-h")) || 64;
    const io = new IntersectionObserver(([e]) => setShow(!!e && !e.isIntersecting && e.boundingClientRect.top < headerH), { threshold: 0, rootMargin: `-${headerH}px 0px 0px 0px` });
    io.observe(el);
    return () => io.disconnect();
  }, [cardRef]);
  return (
    <div className="sticky z-10 h-0" style={{ top: "calc(var(--hu-header-h, 64px) + 0.5rem)" }}>
      <div data-testid="sticky-filters" aria-hidden={!show} inert={!show}
        className={cn("flex w-full items-center gap-1.5 overflow-x-auto rounded-full border bg-card px-2.5 py-1.5 text-[11px] shadow-[var(--shadow-card)] transition duration-200",
          show ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-2 opacity-0")}>
        <Segmented compact name="Time frame (compact)" options={range} value={f.range} onChange={f.setRange} />
        <b className="whitespace-nowrap text-foreground" title={m.view.label}>{m.view.span}</b>
        <span className="text-muted-foreground">vs</span>
        <Segmented compact name="Compare with (compact)" options={compare} value={m.cmpOpt.key} onChange={f.setCompare} />
        <b className="whitespace-nowrap text-foreground" title={m.cmp.label}>{m.cmp.available ? m.cmp.span : "Not available"}</b>
        <Segmented compact name="Benchmark (compact)" options={bench} value={m.bench.key} onChange={f.setBench} />
        <div className="ml-auto shrink-0"><SurveyStrip m={m} mini /></div>
      </div>
    </div>
  );
}

function Spark({ data }: { data: number[] }) {
  if (data.length < 2) return <div className="h-8" />;
  const min = Math.min(...data), max = Math.max(...data), span = max - min || 1;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 100},${28 - ((v - min) / span) * 24}`).join(" ");
  return <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="h-8 w-full" aria-hidden><polyline points={pts} fill="none" stroke="var(--primary)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" /></svg>;
}

function Change({ value, pct, cmp }: { value: number | null; pct?: boolean; cmp: string | null }) {
  if (value == null || !cmp) return <div className="text-xs text-muted-foreground">No comparison</div>;
  const dir = pct ? (value >= 1 ? "up" : value <= -1 ? "down" : "flat") : direction(value);
  const txt = pct ? `${value > 0 ? "+" : ""}${value.toFixed(0)} pts` : signed(value);
  return <div className="text-xs"><b className={cn("tabular-nums", dir === "up" ? "text-success" : dir === "down" ? "text-destructive" : "text-muted-foreground")}>{txt}</b> <span className="text-muted-foreground">vs {cmp}</span></div>;
}

export function KpiCards({ m }: { m: TimeframeModel }) {
  const k = m.kpis, cmp = m.cmp.available ? m.cmp.span : null;
  const benchLine = (v: string | null) => (m.benchOn ? <>{m.bench.label}: <b className="text-foreground">{v ?? "—"}</b></> : <>Benchmark off</>);
  const cards = [
    { label: "Engagement", help: `Average of your team's 12 items for ${m.view.label}.`, value: fmt(k.engagement.value, 2), unit: "/ 5", spark: k.engagement.series, change: <Change value={k.engagement.change} cmp={cmp} />, bottom: benchLine(k.engagement.bench == null ? null : fmt(k.engagement.bench, 2)) },
    { label: "Favorable", help: "Share of answers rated 4 or 5.", value: k.favorable.value == null ? "—" : `${Math.round(k.favorable.value)}%`, unit: "", spark: k.favorable.series, change: <Change pct value={k.favorable.change} cmp={cmp} />, bottom: benchLine(k.favorable.bench == null ? null : `${Math.round(k.favorable.bench)}%`) },
    { label: "Participation", help: "People who answered, out of your team's headcount.", value: k.participation.value == null ? "—" : `${Math.round(k.participation.value)}%`, unit: "", spark: k.participation.series, change: <Change pct value={k.participation.change} cmp={cmp} />, bottom: m.benchOn ? <>Benchmark not shown for participation</> : <>Benchmark off</> },
    { label: "Items improving", help: "Items up by 0.02 or more since the compared surveys.", value: k.items.moves ? String(k.items.moves.up) : "—", unit: k.items.moves ? `of ${k.items.moves.total}` : "", spark: [], change: k.items.moves && cmp ? <div className="text-xs"><b className={cn("tabular-nums", k.items.moves.down ? "text-destructive" : "text-muted-foreground")}>{k.items.moves.down} going down</b> <span className="text-muted-foreground">vs {cmp}</span></div> : <div className="text-xs text-muted-foreground">No comparison</div>, bottom: m.benchOn ? <><b className="text-foreground">{k.items.below ?? "—"}</b> below {m.bench.label}</> : <>Benchmark off</> },
  ];
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((c, i) => { const Icon = KPI_ICONS[i]; return (
        <div key={c.label} className="flex flex-col rounded-2xl border bg-card p-4 shadow-[var(--shadow-card)]" data-testid={`kpi-${c.label}`}>
          <div className="flex items-start gap-2.5">{Icon && <span className={cn("flex size-[34px] shrink-0 items-center justify-center rounded-[11px]", TONES[i])}><Icon className="size-4" /></span>}<div><div className="text-sm font-bold"><Hint text={c.help}><span>{c.label}</span></Hint></div><p className="mt-0.5 text-[10px] text-muted-foreground">{m.view.label}</p></div></div>
          <div className="mt-1 flex items-baseline gap-1.5"><span className="font-display text-3xl font-bold tabular-nums text-foreground" data-testid="kpi-value">{c.value}</span>{c.unit && <span className="text-sm text-muted-foreground">{c.unit}</span>}</div>
          <div className="mt-1">{c.spark.length ? <Spark data={c.spark} /> : <div className="h-8" />}</div>
          <div className="mt-1">{c.change}</div>
          <div className="mt-3 border-t pt-2 text-xs text-muted-foreground">{c.bottom}</div>
        </div>
      ); })}
    </div>
  );
}
