import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { HelpLabel } from "./Hint";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

export type Tone = "mint" | "lavender" | "peach" | "sun";
export const toneCls: Record<Tone, string> = {
  mint: "bg-mint text-mint-foreground",
  lavender: "bg-lavender text-lavender-foreground",
  peach: "bg-peach text-peach-foreground",
  sun: "bg-sun text-sun-foreground",
};

export function Panel({ children, className, tint, tone }: { children: ReactNode; className?: string; tint?: boolean; tone?: Tone }) {
  return (
    <section className={cn("rounded-2xl border p-6 shadow-[var(--shadow-card)] transition-shadow", tone ? toneCls[tone] + " border-transparent" : tint ? "bg-card" : "bg-card", className)}>
      {children}
    </section>
  );
}

export function PageTitle({ title, sub, right }: { title: string; sub?: string | undefined; right?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-3xl font-bold text-foreground sm:text-4xl">{title}</h1>
        {sub && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{children}</div>;
}

export function Stat({ label, value, tone, help }: { label: string; value: ReactNode; tone?: "up" | "down" | "flat"; help?: string }) {
  return (
    <div>
      <Label>{help ? <HelpLabel help={help}>{label}</HelpLabel> : label}</Label>
      <div className={cn("mt-1 text-2xl font-bold tabular-nums", tone === "up" && "text-success", tone === "down" && "text-destructive")}>{value}</div>
    </div>
  );
}

const pillTone = {
  navy: "bg-primary text-primary-foreground",
  soft: "bg-muted text-muted-foreground",
  ok: "bg-mint text-mint-foreground",
  warn: "bg-sun text-sun-foreground",
  bad: "bg-peach text-peach-foreground",
  lavender: "bg-lavender text-lavender-foreground",
} as const;
const statusHelp: Record<string, string> = {
  draft: "Saved draft. You can adjust its blocks, schedule and notes.",
  new: "Recommended plan awaiting your review. You can adjust it before accepting.",
  proposed: "Recommended plan awaiting your review.",
  accepted: "Approved plan, ready to start. Its sequence is read-only.",
  "in progress": "Work has started. Its sequence is read-only; progress is recorded in Follow-up.",
  completed: "Finished plan. Its details are read-only.",
  deleted: "Removed from active work. Its history is retained.",
  removed: "Removed from active work. Its history is retained.",
  active: "Approved library block available for eligible plans.",
  suspended: "Not available for new plans. Existing use and history are retained.",
  "Fits next": "This block links to the last step on the Action Graph.",
  "unsaved changes": "Your latest adjustments have not been saved.",
  Supported: "Approved sources support the evidence shown; this is not proof of a causal effect.",
  Partial: "Approved evidence covers only part of this explanation.",
  "No approved evidence": "No approved source supports this block yet.",
};
export function Pill({ children, tone = "soft", className, help }: { children: ReactNode; tone?: keyof typeof pillTone; className?: string; help?: string }) {
  const text = help ?? (typeof children === "string" ? statusHelp[children] : undefined);
  const content = <span tabIndex={text ? 0 : undefined} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", text && "cursor-help focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", pillTone[tone], className)}>{children}</span>;
  return text ? <TooltipProvider delayDuration={350}><Tooltip><TooltipTrigger asChild>{content}</TooltipTrigger><TooltipContent>{text}</TooltipContent></Tooltip></TooltipProvider> : content;
}

export function IconBubble({ children, tone = "mint" }: { children: ReactNode; tone?: Tone }) {
  return <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", toneCls[tone])}>{children}</span>;
}

export function Meter({ value, tone = "primary" }: { value: number; tone?: "primary" | "peach" | "lavender" }) {
  const c = tone === "primary" ? "bg-primary" : tone === "peach" ? "bg-peach-foreground" : "bg-lavender-foreground";
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <div className={cn("h-full rounded-full transition-all duration-700", c)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function PrivacyHidden() {
  return (
    <div className="rounded-2xl border border-dashed bg-muted/60 p-6 text-center text-sm font-medium text-muted-foreground">
      Fewer than 5 responses. Results hidden to protect privacy.
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed bg-muted/40 p-6 text-center text-sm text-muted-foreground">{children}</div>;
}

export const money = (n: unknown) => (n === null || n === undefined ? "—" : `${Number(n) < 0 ? "-" : ""}$${Math.abs(Number(n)).toLocaleString("en-US", { maximumFractionDigits: 0 })}`);
export const fmt = (n: unknown, d = 1) => (n === null || n === undefined ? "—" : Number(n).toFixed(d));
export const signed = (n: unknown) => (n === null || n === undefined ? "—" : `${Number(n) > 0 ? "+" : ""}${Number(n).toFixed(2)}`);
