import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { CoachPortrait } from "@/components/hu/CoachPortrait";
import { useApp } from "@/lib/app-state";
import { blocksQ, edgesQ, sourcesQ } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Label, PageTitle, Panel, Pill } from "@/components/hu/kit";

export const Route = createFileRoute("/_authenticated/blocks/$blockId")({
  head: ({ params }) => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: `${params.blockId} block detail — HuddleUp` },
      { name: "description", content: `Full definition, rules, evidence and graph links for approved block ${params.blockId}.` },
      { property: "og:title", content: `${params.blockId} — HuddleUp block` },
      { property: "og:description", content: "Approved management action block with rules and evidence." },
    ],
  }),
  component: BlockDetail,
});

function rulesText(r: { focus_item?: string; min_respondents?: number; team_size_below?: number; optional?: boolean; requires_prior_any?: string[]; requires_in_plan_any?: string[]; measurement_window_weeks?: number }, kind: "elig" | "excl") {
  const out: string[] = [];
  if (r.focus_item) out.push(`The team's focus item must be ${r.focus_item}.`);
  if (r.min_respondents) out.push(`At least ${r.min_respondents} people must have responded.`);
  if (r.team_size_below) out.push(`Not used for teams with fewer than ${r.team_size_below} people.`);
  if (r.optional) out.push("Add-on only: it is never recommended as the first block of a plan.");
  if (r.requires_prior_any?.length) out.push(`Requires one of ${r.requires_prior_any.join(", ")} earlier in the plan or completed by the team in the last 90 days.`);
  if (r.requires_in_plan_any?.length) out.push(`Requires one of ${r.requires_in_plan_any.join(", ")} in the same plan.`);
  if (r.measurement_window_weeks) out.push(`Measurement window: ${r.measurement_window_weeks} weeks after the last block.`);
  if (!out.length) out.push(kind === "elig" ? "No special conditions." : "No exclusions.");
  return out;
}

function BlockDetail() {
  const { blockId } = Route.useParams();
  const { setBlockId } = useApp();
  const nav = useNavigate();
  const { data: blocks } = useQuery(blocksQ);
  const { data: edges } = useQuery(edgesQ);
  const { data: sources } = useQuery(sourcesQ);
  const b = blocks?.find((x) => x.block_id === blockId);
  if (!blocks) return <div className="h-40 animate-pulse rounded-xl bg-muted" />;
  if (!b) return <Panel>Block not found.</Panel>;
  const pre = edges?.filter((e) => e.to_block_id === blockId).map((e) => e.from_block_id) ?? [];
  const post = edges?.filter((e) => e.from_block_id === blockId).map((e) => e.to_block_id) ?? [];
  const link = (id: string) => (
    <Link key={id} to="/blocks/$blockId" params={{ blockId: id }} className="rounded-md border bg-card px-2 py-1 font-mono text-xs font-semibold text-primary hover:bg-secondary">{id}</Link>
  );

  return (
    <div>
      <PageTitle
        title={b.name}
        sub={`${b.block_id} · version ${b.version} · ${b.q12_item === "any" ? "Any Q12 item" : b.q12_item}`}
        right={
          <div className="flex items-center gap-2">
            <Pill tone={b.status === "active" ? "ok" : "warn"}>{b.status}</Pill>
            {b.status === "active" && (
              <Button className="h-auto flex-wrap py-2" onClick={() => { setBlockId(b.block_id); nav({ to: "/coach" }); }}><CoachPortrait className="size-4" /> Open coach for this block</Button>
            )}
          </div>
        }
      />
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel tint className="lg:col-span-2">
          {b.evidence_strength && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Pill tone={b.evidence_strength === "strong" ? "ok" : b.evidence_strength === "moderate" ? "navy" : "warn"} {...(b.evidence_note ? { help: b.evidence_note } : {})}>Evidence: {b.evidence_strength}</Pill>
              {b.evidence_note && <span className="text-xs text-muted-foreground">{b.evidence_note}</span>}
            </div>
          )}
          <dl className="grid gap-4 sm:grid-cols-2">
            {([["Objective", b.objective], ["Engagement need", b.engagement_need], ["Actor", b.actor], ["Duration", b.duration_minutes ? `${b.duration_minutes} minutes` : null], ["Cadence", b.cadence], ["Measurement", b.measurement]] as const).map(([k, v]) => (
              <div key={k}><Label>{k}</Label><dd className="mt-1 text-sm">{v ?? "Not defined yet (draft)"}</dd></div>
            ))}
            <div className="sm:col-span-2"><Label>Instructions</Label><dd className="mt-1 text-sm">{b.instructions ?? "Not defined yet (draft)"}</dd></div>
            <div className="sm:col-span-2"><Label>Risk notes</Label><dd className="mt-1 text-sm">{b.risk_notes ?? "—"}</dd></div>
          </dl>
        </Panel>
        <div className="space-y-5">
          <Panel>
            <Label>Eligible when</Label>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-sm">{rulesText(b.eligibility_rules as never, "elig").map((t) => <li key={t}>{t}</li>)}</ul>
            <div className="mt-4"><Label>Excluded when</Label></div>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-sm">{rulesText(b.exclusion_rules as never, "excl").map((t) => <li key={t}>{t}</li>)}</ul>
          </Panel>
          <Panel>
            <Label>Action Graph</Label>
            <div className="mt-2 text-xs text-muted-foreground">Comes after</div>
            <div className="mt-1 flex flex-wrap gap-1.5">{pre.length ? pre.map(link) : <span className="text-sm">—</span>}</div>
            <div className="mt-3 text-xs text-muted-foreground">Leads to</div>
            <div className="mt-1 flex flex-wrap gap-1.5">{post.length ? post.map(link) : <span className="text-sm">—</span>}</div>
          </Panel>
        </div>
        <Panel className="lg:col-span-3">
          <Label>Cited sources</Label>
          {!b.evidence_source_ids.length && <p className="mt-2 text-sm text-muted-foreground">No approved source is cited for this block yet.</p>}
          <ul className="mt-2 space-y-3">
            {b.evidence_source_ids.map((id) => {
              const s = sources?.find((x) => x.source_id === id);
              return (
                <li key={id} className="text-sm">
                  <span className="font-mono font-semibold text-primary">[{id}]</span> {s?.citation}
                  {s?.url && <a href={s.url} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-1 text-primary hover:underline">Open <ExternalLink className="size-3" /></a>}
                  {s?.summary && <p className="mt-1 text-muted-foreground">{s.summary}</p>}
                  {s && !s.read_in_full && <Pill tone="warn" className="mt-1">Not yet read in full</Pill>}
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
