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

export type Pt = { x: number; y: number };

/** Sequence stage per block: average plan position when used, else depth in design edges. */
export function sequenceStages(ids: string[], links: NetLink[], plans: NetPlan[], asOf: string): Map<string, number> {
  const t = new Date(asOf).getTime();
  const sum = new Map<string, { s: number; n: number }>();
  for (const p of plans) {
    if (new Date(p.created_at).getTime() > t || p.status === "deleted") continue;
    [...p.blocks].sort((a, b) => a.position - b.position).forEach((b, i) => {
      const v = sum.get(b.block_id) ?? { s: 0, n: 0 }; v.s += i + 1; v.n += 1; sum.set(b.block_id, v);
    });
  }
  const depth = new Map<string, number>(ids.map(id => [id, 1]));
  for (let k = 0; k < ids.length; k++) for (const l of links) if (l.design && depth.has(l.from) && depth.has(l.to)) depth.set(l.to, Math.min(3, Math.max(depth.get(l.to)!, depth.get(l.from)! + 1)));
  return new Map(ids.map(id => { const v = sum.get(id); return [id, v ? Math.min(4, Math.max(1, Math.round(v.s / v.n))) : depth.get(id)!]; }));
}

/** Deterministic force layout (no randomness): nodes start on a circle, links pull, nodes repel, areas cluster. */
export function forceLayout(ids: string[], group: (id: string) => number, links: { from: string; to: string; w: number }[], w: number, h: number): Map<string, Pt> {
  const n = Math.max(ids.length, 1);
  const p = ids.map((id, i) => ({ id, x: w / 2 + Math.cos((i / n) * 6.283) * w * 0.3, y: h / 2 + Math.sin((i / n) * 6.283) * h * 0.3 }));
  const idx = new Map(p.map((q, i) => [q.id, i]));
  const anchors = [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7]];
  for (let it = 0; it < 220; it++) {
    const f = p.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      const dx = p[i]!.x - p[j]!.x, dy = p[i]!.y - p[j]!.y, d2 = Math.max(dx * dx + dy * dy, 25), k = 2600 / d2;
      f[i]!.x += dx * k / 10; f[i]!.y += dy * k / 10; f[j]!.x -= dx * k / 10; f[j]!.y -= dy * k / 10;
    }
    for (const l of links) {
      const a = idx.get(l.from), b = idx.get(l.to); if (a === undefined || b === undefined) continue;
      const dx = p[b]!.x - p[a]!.x, dy = p[b]!.y - p[a]!.y, k = 0.004 * Math.min(l.w, 4);
      f[a]!.x += dx * k; f[a]!.y += dy * k; f[b]!.x -= dx * k; f[b]!.y -= dy * k;
    }
    p.forEach((q, i) => {
      const an = anchors[group(q.id) % 4]!;
      f[i]!.x += (an[0]! * w - q.x) * 0.03; f[i]!.y += (an[1]! * h - q.y) * 0.03;
      q.x = Math.min(w - 150, Math.max(70, q.x + Math.max(-20, Math.min(20, f[i]!.x))));
      q.y = Math.min(h - 40, Math.max(40, q.y + Math.max(-20, Math.min(20, f[i]!.y))));
    });
  }
  return new Map(p.map(q => [q.id, { x: q.x, y: q.y }]));
}
