import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Friendly per-team plan number (1, 2, 3…) by creation order over real plans only; simulated history keeps its plan_id. */
export function planNumber(plans: { plan_id: string; created_at?: string | null; is_simulated?: boolean | null }[] | undefined, planId: string): number | null {
  const sorted = [...(plans ?? [])].filter((p) => !p.is_simulated).sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")) || a.plan_id.localeCompare(b.plan_id));
  const i = sorted.findIndex((p) => p.plan_id === planId);
  return i < 0 ? null : i + 1;
}
