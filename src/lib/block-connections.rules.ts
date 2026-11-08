import { z } from 'zod';
import { availableBlock } from './maturity.rules';
import type { Block, Edge } from './engine';
import { evidenceLevel, type EvidenceLevel } from './evidence.rules';

export const connectionOutput = z.object({
  summary: z.string().min(1).max(1200),
  suggestions: z.array(z.object({
    from: z.string().min(1), to: z.string().min(1),
    reason: z.string().min(10).max(1000),
    evidence_refs: z.array(z.string()).min(1).max(8),
    limitation: z.string().min(1).max(600),
  }).strict()).max(3),
}).strict();
export type ConnectionOutput = z.infer<typeof connectionOutput>;
export type ConnectionContext = {
  completed_sequence: string[]; has_outcome: boolean; blocks: Block[]; edges: Edge[];
  history: { ref: string; sequence: string[]; metric_id: string; cycles: number; avg_delta: number; evidence_level?: EvidenceLevel }[];
  historical_blocks: unknown[];
  connection_history: { id: string; kind: string; from_block_id: string; to_block_id: string; reason: string; created_at: string }[];
  sources: { ref: string; summary: string }[]; history_limit: number;
  /** Strength of every connection used in plans; evidence reference "link:FROM>TO:FOCUS". */
  connection_stats?: { from_block_id: string; to_block_id: string; focus_item: string; times_used: number; outcomes?: number | null; avg_change: number | null; evidence_level?: EvidenceLevel }[];
  /** Agent-suggested connections not yet in the catalog. */
  trial_links?: { from_block_id: string; to_block_id: string; reason: string }[];
};
/** Evidence reference for a connection-stats row. */
export const linkRef = (s: { from_block_id: string; to_block_id: string; focus_item: string }) => `link:${s.from_block_id}>${s.to_block_id}:${s.focus_item}`;

/** Mark every history and connection-stats row with the shared evidence level; "Too early" rows are context only. */
export function annotateEvidence(ctx: ConnectionContext, sd: number): ConnectionContext {
  return {
    ...ctx,
    history: ctx.history.map(h => ({ ...h, evidence_level: evidenceLevel(h.cycles, h.avg_delta, sd).level })),
    connection_stats: (ctx.connection_stats ?? []).map(c => ({ ...c, evidence_level: evidenceLevel(Number(c.outcomes ?? 0), c.avg_change, sd).level })),
  };
}
const usableLevel = (l: EvidenceLevel | undefined) => l === 'early_signal' || l === 'consistent';
/** AI proposes relationships only; existing engine ordering/eligibility still governs plans. */
export function validateConnections(output: unknown, ctx: ConnectionContext, now = Date.now()): ConnectionOutput {
  const parsed = connectionOutput.parse(output);
  const active = new Set(ctx.blocks.filter(b => availableBlock(b, now) && !b.block_id.startsWith('FUP_')).map(b => b.block_id));
  const refs = new Set([...ctx.history.map(h => h.ref), ...ctx.sources.map(s => s.ref), ...ctx.connection_history.map(h => `connection:${h.id}`), ...(ctx.connection_stats ?? []).map(linkRef)]);
  const existing = new Set(ctx.edges.map(e => `${e.from_block_id}>${e.to_block_id}`));
  const previous = new Set(ctx.connection_history.filter(h => h.kind === 'suggested').map(h => `${h.from_block_id}>${h.to_block_id}`));
  const seen = new Set<string>();
  for (const s of parsed.suggestions) {
    const key = `${s.from}>${s.to}`;
    if (!active.has(s.from) || !active.has(s.to) || s.from === s.to) throw new Error('Connections require two distinct active blocks');
    if (existing.has(key) || previous.has(key) || seen.has(key)) throw new Error('Connection already exists or was suggested');
    if (s.evidence_refs.some(r => !refs.has(r))) throw new Error('Unknown historical evidence reference');
    if (!s.evidence_refs.some(r => ctx.history.some(h => h.ref === r && (h.evidence_level === undefined || usableLevel(h.evidence_level))) || ctx.sources.some(h => h.ref === r) || (ctx.connection_stats ?? []).some(c => linkRef(c) === r && (c.evidence_level === undefined || usableLevel(c.evidence_level))))) throw new Error('A suggestion needs Early signal or better outcome evidence, or an approved source');
    if (/\b(caused|causes|guarantees|guaranteed|led to|resulted in)\b/i.test(`${s.reason} ${s.limitation}`)) throw new Error('Causal claims are not allowed');
    seen.add(key);
  }
  return parsed;
}

export function completionNeedsLearning(oldStatus: string | null, newStatus: string) {
  return newStatus === 'completed' && oldStatus !== 'completed';
}
/** A Follow-up result counts when it is comparable with n >= 5 on both sides and either has a plan_followups row or a legacy 84-day window. */
export function reportableLearningOutcome(o: { comparable_flag: boolean; n_baseline: number | null; n_followup: number | null; delta: number | null; window_days: number; has_followup_row?: boolean }) {
  return o.comparable_flag && (o.n_baseline ?? 0) >= 5 && (o.n_followup ?? 0) >= 5 && o.delta !== null && (o.window_days === 84 || o.has_followup_row === true);
}