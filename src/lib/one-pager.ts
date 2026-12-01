// Executive one-page team snapshot (A4, one page). Pure data in, jsPDF out; drawn charts, no screenshots.
type RGB = [number, number, number];
const C = {
  green: [22, 74, 52] as RGB, deep: [14, 52, 36] as RGB, mint: [214, 240, 226] as RGB, mintFg: [38, 104, 74] as RGB,
  peach: [250, 232, 214] as RGB, peachFg: [168, 84, 28] as RGB, lav: [232, 230, 246] as RGB, ink: [24, 32, 28] as RGB,
  muted: [110, 118, 112] as RGB, line: [226, 228, 222] as RGB, bg: [250, 249, 244] as RGB, red: [184, 64, 48] as RGB,
};
export type OnePagerInput = {
  team: { name: string; function: string; headcount: number; manager: string };
  items: { id: string; label: string; team: number | null; company: number | null; favorable: number | null }[];
  respondents: number | null;
  scope?: { window: string; compare: string; benchmark: string };
  focus: { id: string; label: string; trend: { wave: string; value: number }[]; suggested: boolean } | null;
  plans: { number: number; area: string; areaLabel: string; status: string; progress: number | null; members: number | null; viewed: number | null; blocks: string[] }[];
  financial?: { total: number | null; illustrative: boolean };
};
const f2 = (n: number | null | undefined) => (n == null ? "—" : n.toFixed(2));
const sgn = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(2)}`;

export async function buildOnePager(d: OnePagerInput) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, M = 14;
  const fill = (c: RGB) => doc.setFillColor(...c);
  const color = (c: RGB) => doc.setTextColor(...c);
  const font = (size: number, bold = false) => { doc.setFont("helvetica", bold ? "bold" : "normal"); doc.setFontSize(size); };
  const text = (t: string, x: number, y: number, o: { size?: number; bold?: boolean; c?: RGB; align?: "left" | "right" | "center"; maxW?: number } = {}) => {
    font(o.size ?? 9, o.bold); color(o.c ?? C.ink);
    const lines = o.maxW ? doc.splitTextToSize(t, o.maxW) : [t];
    doc.text(lines, x, y, { align: o.align ?? "left" });
    return lines.length * (o.size ?? 9) * 0.42;
  };

  const vis = d.items.filter(i => i.team != null);
  const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const teamMean = avg(vis.map(i => i.team)), coMean = avg(vis.map(i => i.company)), fav = avg(vis.map(i => i.favorable));
  const gaps = vis.map(i => ({ ...i, gap: (i.team ?? 0) - (i.company ?? i.team ?? 0) }));
  const strong = [...gaps].sort((a, b) => b.gap - a.gap || (b.team ?? 0) - (a.team ?? 0)).slice(0, 2);
  const weak = [...gaps.filter(g => (d.scope ? g.gap <= -0.05 + 1e-9 : g.gap < -0.05)).sort((a, b) => a.gap - b.gap), ...[...gaps].sort((a, b) => (a.team ?? 0) - (b.team ?? 0))].filter((g, i, arr) => arr.findIndex(x => x.id === g.id) === i).slice(0, 2);
  const below = gaps.filter(g => (d.scope ? g.gap <= -0.05 + 1e-9 : g.gap < -0.05)).length;
  const active = d.plans.filter(p => ["accepted", "in_progress"].includes(p.status));
  const totMembers = active.reduce((a, p) => a + (p.members ?? 0), 0), totViewed = active.reduce((a, p) => a + (p.viewed ?? 0), 0);
  const participation = totMembers ? totViewed / totMembers : null;
  const avgProg = avg(active.map(p => p.progress));
  const benchmarkName = d.scope?.benchmark ?? "the company average";
  const verdict = d.scope?.benchmark === "Benchmark off" ? "not compared (benchmark off)" : teamMean == null || coMean == null ? "Results are limited for this team." : teamMean - coMean >= 0.05 ? `above ${benchmarkName}` : teamMean - coMean <= -0.05 ? `below ${benchmarkName}` : `in line with ${benchmarkName}`;

  // Background + header
  fill(C.bg); doc.rect(0, 0, W, 297, "F");
  fill(C.deep); doc.rect(0, 0, W, 34, "F");
  text("TEAM ENGAGEMENT SNAPSHOT", M, 11, { size: 8, bold: true, c: [160, 220, 190] });
  text(d.team.name, M, 21, { size: 20, bold: true, c: [255, 255, 255] });
  text(`${d.team.function} · ${d.team.headcount} people · Manager: ${d.team.manager}`, M, 28, { size: 9, c: [210, 232, 220] });
  text(new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }), W - M, 21, { size: 9, c: [210, 232, 220], align: "right" });
  text("Gallup Q12 · 1–5 scale", W - M, 28, { size: 8, c: [160, 220, 190], align: "right" });

  if (d.scope) text(`${d.scope.window} | vs ${d.scope.compare} | ${d.scope.benchmark}`, M, 36.5, { size: 6.5, c: C.muted, maxW: W - 2 * M });

  // Bottom line
  let y = 43;
  fill(C.mint); doc.roundedRect(M, y - 5, W - 2 * M, 22, 3, 3, "F");
  text("THE BOTTOM LINE", M + 5, y + 1, { size: 7.5, bold: true, c: C.mintFg });
  const bl = `Engagement is ${verdict}${teamMean != null && coMean != null ? ` (${f2(teamMean)} vs. ${f2(coMean)})` : ""}. ` +
    `Strengths: ${strong.map(s => s.label).join(" and ")}. Biggest opportunity: ${weak.map(s => s.label).join(" and ")}. ` +
    `${active.length ? `${active.length} team action plan${active.length > 1 ? "s are" : " is"} underway${participation != null ? `, with ${Math.round(participation * 100)}% of the team engaged` : ""}.` : "No action plan is underway yet."}`;
  text(bl, M + 5, y + 7, { size: 10, bold: true, c: C.ink, maxW: W - 2 * M - 10 });

  // KPI tiles
  y = 70;
  const kpis: { k: string; v: string; s: string; tone: RGB }[] = [
    { k: "Engagement mean", v: f2(teamMean), s: coMean != null && teamMean != null ? `${sgn(teamMean - coMean)} vs. ${d.scope ? "benchmark" : "company"}` : "", tone: C.mint },
    { k: "Favorable (4–5)", v: fav != null ? `${Math.round(fav)}%` : "—", s: "avg. across Q12 items", tone: C.lav },
    { k: d.scope ? "Items below benchmark" : "Items below company", v: d.scope?.benchmark === "Benchmark off" ? "—" : `${below}/${vis.length}`, s: d.scope ? "gap of -0.05 or less" : "gap greater than 0.05", tone: C.peach },
    { k: "Plans underway", v: String(active.length), s: avgProg != null ? `${Math.round(avgProg * 100)}% avg. progress` : "none active", tone: C.mint },
    { k: "Team participation", v: participation != null ? `${Math.round(participation * 100)}%` : "—", s: "opened their plan", tone: C.lav },
  ];
  if (d.financial && d.financial.total != null) {
    kpis.push({ k: "Est. impact", v: `$${Math.abs(d.financial.total).toLocaleString("en-US", { maximumFractionDigits: 0 })}`, s: d.financial.illustrative ? "illustrative estimate" : "estimated impact", tone: C.peach });
  }
  const kw = (W - 2 * M - (kpis.length - 1) * 3) / kpis.length;
  kpis.forEach((k, i) => {
    const x = M + i * (kw + 3);
    fill(k.tone); doc.roundedRect(x, y, kw, 24, 3, 3, "F");
    text(k.k.toUpperCase(), x + 3, y + 5.5, { size: 6.2, bold: true, c: C.muted });
    text(k.v, x + 3, y + 15, { size: 17, bold: true, c: C.deep });
    text(k.s, x + 3, y + 20.5, { size: 6.5, c: C.muted });
  });

  // Chart: Q12 profile team vs company
  y = 102;
  text(d.scope ? `Q12 profile — team vs. ${benchmarkName}` : "Q12 profile — team vs. company", M, y, { size: d.scope ? 9 : 11, bold: true });
  text(d.scope ? "Bar = team mean · tick = benchmark · orange = below benchmark" : "Bar = team mean · tick = company mean · orange = below company", M, y + 4.5, { size: 7.5, c: C.muted });
  const cx = M + 62, cw = 92, rowH = 6.1;
  let ry = y + 10;
  [1, 2, 3, 4, 5].forEach(t => { const gx = cx + ((t - 1) / 4) * cw; doc.setDrawColor(...C.line); doc.setLineWidth(0.2); doc.line(gx, ry - 1, gx, ry + d.items.length * rowH); text(String(t), gx, ry + d.items.length * rowH + 3.5, { size: 6.5, c: C.muted, align: "center" }); });
  for (const it of d.items) {
    text(`${it.id}  ${it.label}`, M, ry + 3.6, { size: 7.5, c: C.ink, maxW: 60 });
    if (it.team == null) { text("Hidden (n<5)", cx + 1, ry + 3.6, { size: 7, c: C.muted }); ry += rowH; continue; }
    const isBelow = it.company != null && (d.scope ? it.team - it.company <= -0.05 + 1e-9 : it.team - it.company < -0.05);
    const isFocus = d.focus?.id === it.id;
    fill(isBelow ? [232, 150, 96] : C.green); doc.roundedRect(cx, ry + 0.8, Math.max(1, ((it.team - 1) / 4) * cw), 3.8, 1, 1, "F");
    if (it.company != null) { const tx = cx + ((it.company - 1) / 4) * cw; doc.setDrawColor(...C.ink); doc.setLineWidth(0.6); doc.line(tx, ry, tx, ry + 5.4); }
    text(it.team.toFixed(2), cx + cw + 3, ry + 3.6, { size: 7.5, bold: true });
    if (it.company != null) text(sgn(it.team - it.company), cx + cw + 13, ry + 3.6, { size: 7, c: isBelow ? C.red : C.mintFg });
    if (isFocus) text("FOCUS", cx + cw + 24, ry + 3.6, { size: 6, bold: true, c: C.peachFg });
    ry += rowH;
  }

  // Focus trend + plans
  y = ry + 10;
  const half = (W - 2 * M - 6) / 2;
  fill([255, 255, 255]); doc.roundedRect(M, y, half, 58, 3, 3, "F");
  text(d.focus ? `Focus area: ${d.focus.id} ${d.focus.label}` : "Focus area", M + 4, y + 6, { size: 9.5, bold: true, maxW: half - 8 });
  if (d.focus) {
    text(d.focus.suggested ? "Lowest-scoring item, suggested by the engine" : "Chosen by the manager", M + 4, y + 16, { size: 7, c: C.muted });
    const tr = d.focus.trend, bx = M + 8, bw = half - 16, by = y + 50, bh = 30;
    const step = bw / Math.max(1, tr.length);
    tr.forEach((t, i) => {
      const h = ((t.value - 1) / 4) * bh, x = bx + i * step + step * 0.2;
      fill(i === tr.length - 1 ? C.green : C.mint); doc.roundedRect(x, by - h, step * 0.6, h, 1, 1, "F");
      text(t.value.toFixed(2), x + step * 0.3, by - h - 1.5, { size: 7.5, bold: true, align: "center" });
      text(t.wave, x + step * 0.3, by + 4, { size: 6.5, c: C.muted, align: "center" });
    });
    const firstPoint = tr[0], lastPoint = tr.at(-1);
    if (tr.length > 1 && firstPoint && lastPoint) { const dlt = lastPoint.value - firstPoint.value; text(`${d.scope ? "First to last shown survey" : "Change since baseline"}: ${sgn(dlt)}`, M + 4, y + 11, { size: 7.5, bold: true, c: dlt >= 0 ? C.mintFg : C.red }); }
  } else text("No focus area visible.", M + 4, y + 16, { size: 8, c: C.muted });

  const px = M + half + 6;
  fill([255, 255, 255]); doc.roundedRect(px, y, half, 58, 3, 3, "F");
  text("Action plans (team-level)", px + 4, y + 6, { size: 9.5, bold: true });
  let py = y + 13;
  const shown = d.plans.filter(p => p.status !== "removed").slice(0, 5);
  if (!shown.length) text("No plans yet.", px + 4, py + 2, { size: 8, c: C.muted });
  for (const p of shown) {
    { font(7.8, true); let t = `Plan #${p.number} · ${p.area} ${p.areaLabel}`; while (doc.getTextWidth(t) > half - 36 && t.length > 8) t = t.slice(0, -2); if (t !== `Plan #${p.number} · ${p.area} ${p.areaLabel}`) t = t.trimEnd() + "…"; text(t, px + 4, py, { size: 7.8, bold: true }); }
    const tone: RGB = p.status === "completed" ? C.mint : p.status === "in_progress" ? C.peach : C.lav;
    fill(tone); doc.roundedRect(px + half - 28, py - 3.2, 24, 4.4, 2, 2, "F");
    text(p.status.replace("_", " "), px + half - 16, py, { size: 6.5, bold: true, align: "center" });
    const pr = p.status === "completed" ? 1 : p.progress ?? 0;
    fill(C.line); doc.roundedRect(px + 4, py + 2, half - 34, 1.8, 0.9, 0.9, "F");
    fill(C.green); doc.roundedRect(px + 4, py + 2, Math.max(0.5, (half - 34) * pr), 1.8, 0.9, 0.9, "F");
    text(`${Math.round(pr * 100)}%${p.members != null ? ` · ${p.viewed ?? 0}/${p.members} engaged` : ""}`, px + half - 4, py + 3.6, { size: 6.5, c: C.muted, align: "right" });
    py += 9;
  }

  // Recommended next moves
  y += 63;
  text("What leadership should know", M, y, { size: 11, bold: true });
  const moves = [
    `Protect the strengths: ${strong.map(s => `${s.id} ${s.label} (${f2(s.team)})`).join(", ")}.`,
    `Close the gap on ${weak.map(s => `${s.id} ${s.label} (${f2(s.team)})`).join(" and ")} through the team's action plan.`,
    participation != null && participation < 0.5 ? "Participation is still low. Ask the manager to bring the plan into the next team huddle." : "Keep the cadence: follow-up pulse six weeks after the plan starts.",
  ];
  let my = y + 6;
  moves.forEach((m, i) => { fill(C.green); doc.circle(M + 2, my - 1.2, 1.9, "F"); text(String(i + 1), M + 2, my - 0.1, { size: 6.5, bold: true, c: [255, 255, 255], align: "center" }); my += text(m, M + 6, my, { size: 8.5, maxW: W - 2 * M - 8 }) + 2.5; });

  // Footer
  doc.setDrawColor(...C.line); doc.line(M, 284, W - M, 284);
  text(`Method: team means exclude the manager; groups under 5 respondents are hidden. ${d.respondents ? `${d.respondents} respondents. ` : ""}Changes are associations, not proof of cause. Synthetic demo data — not Gallup data.${d.financial && d.financial.total != null ? " Dollar figures use Gallup coefficients and are estimates." : ""}`, M, 288, { size: 6.5, c: C.muted, maxW: W - 2 * M });
  return doc;
}
