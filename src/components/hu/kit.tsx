import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Panel({ children, className, tint }: { children: ReactNode; className?: string; tint?: boolean }) {
  return (
    <section className={cn("rounded-xl border p-5 shadow-[var(--shadow-card)]", tint ? "bg-card" : "bg-background", className)}>
      {children}
    </section>
  );
}

export function PageTitle({ title, sub, right }: { title: string; sub?: string | undefined; right?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold text-primary sm:text-3xl">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{children}</div>;
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: "up" | "down" | "flat" }) {
  return (
    <div>
      <Label>{label}</Label>
      <div className={cn("mt-1 text-2xl font-bold tabular-nums", tone === "up" && "text-success", tone === "down" && "text-destructive")}>{value}</div>
    </div>
  );
}

const pillTone = {
  navy: "bg-primary text-primary-foreground",
  soft: "bg-secondary text-secondary-foreground",
  ok: "bg-success-soft text-success",
  warn: "bg-warning-soft text-foreground",
  bad: "bg-destructive/10 text-destructive",
} as const;
export function Pill({ children, tone = "soft", className }: { children: ReactNode; tone?: keyof typeof pillTone; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", pillTone[tone], className)}>{children}</span>;
}

export function PrivacyHidden() {
  return (
    <div className="rounded-xl border border-dashed bg-muted p-6 text-center text-sm font-medium text-muted-foreground">
      Fewer than 5 responses. Results hidden to protect privacy.
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{children}</div>;
}

export const fmt = (n: unknown, d = 1) => (n === null || n === undefined ? "—" : Number(n).toFixed(d));
export const signed = (n: unknown) => (n === null || n === undefined ? "—" : `${Number(n) > 0 ? "+" : ""}${Number(n).toFixed(2)}`);
