import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Friendly per-team plan number (1, 2, 3…) by creation order; the real plan_id stays for traceability. */
export function planNumber(plans: { plan_id: string; created_at?: string | null }[] | undefined, planId: string): number {
  const sorted = [...(plans ?? [])].sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")) || a.plan_id.localeCompare(b.plan_id));
  const i = sorted.findIndex((p) => p.plan_id === planId);
  return i < 0 ? 1 : i + 1;
}
