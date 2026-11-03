// Pure rules for the Block Network time-lapse. Connections are derived only from
// recorded data: library design edges plus block-to-block sequences in saved plans.
export type Dimension = "basic" | "individual" | "teamwork" | "growth";
export const DIMENSIONS: { id: Dimension; label: string }[] = [
  { id: "basic", label: "Basic Needs" },
  { id: "individual", label: "Individual" },
  { id: "teamwork", label: "Teamwork" },
  { id: "growth", label: "Growth" },
];

export function dimensionOf(q12Item: string): Dimension {
  const n = Number(q12Item.replace(/\D/g, ""));
  if (n <= 2) return "basic";
  if (n <= 6) return "individual";
  if (n <= 10) return "teamwork";
  return "growth";
}

export type NetPlan = { created_at: string; status: string; blocks: { block_id: string; position: number }[] };
export type NetLink = { from: string; to: string; key: string; design: boolean; uses: number; completed: number; firstSeen: string | null };

/** Connections visible at `asOf`: design edges always, plan sequences once a plan existed. */
export function networkAt(designEdges: { from_block_id: string; to_block_id: string }[], plans: NetPlan[], asOf: string): NetLink[] {
  const map = new Map<string, NetLink>();
  for (const e of designEdges) {
    const key = `${e.from_block_id}>${e.to_block_id}`;
    map.set(key, { from: e.from_block_id, to: e.to_block_id, key, design: true, uses: 0, completed: 0, firstSeen: null });
  }
  const t = new Date(asOf).getTime();
  for (const p of plans) {
    if (new Date(p.created_at).getTime() > t || p.status === "deleted") continue;
    const seq = [...p.blocks].sort((a, b) => a.position - b.position);
    for (let i = 0; i + 1 < seq.length; i++) {
      const x = seq[i]!, y = seq[i + 1]!;
      const key = `${x.block_id}>${y.block_id}`;
      const link = map.get(key) ?? { from: x.block_id, to: y.block_id, key, design: false, uses: 0, completed: 0, firstSeen: null };
      link.uses += 1;
      if (p.status === "completed") link.completed += 1;
      if (!link.firstSeen || p.created_at < link.firstSeen) link.firstSeen = p.created_at;
      map.set(key, link);
    }
  }
  return [...map.values()];
}

/** Monthly checkpoints from the first plan to `today`, inclusive. */
export function timelineMonths(plans: NetPlan[], today: string): string[] {
  const first = plans.map(p => p.created_at).sort()[0] ?? today;
  const d = new Date(first); const end = new Date(today);
  const out: string[] = [];
  let y = d.getUTCFullYear(), m = d.getUTCMonth();
  while (new Date(Date.UTC(y, m + 1, 0, 23, 59, 59)) < end) {
    out.push(new Date(Date.UTC(y, m + 1, 0, 23, 59, 59)).toISOString());
    m++; if (m > 11) { m = 0; y++; }
  }
  out.push(end.toISOString());
  return out;
}
