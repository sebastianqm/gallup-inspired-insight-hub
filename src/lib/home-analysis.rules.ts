import * as tf from './timeframe.rules';

/** Shared filters, counted on an item's own surveys when selected, including pulses. */
export function trendWindows(rows: tf.ScoreRow[], teamId: string, waves: tf.WaveRow[], item: string | null, range: tf.RangeKey, compare: tf.CompareKey) {
  const full = tf.fullSurveys(rows, teamId, waves);
  const own = item ? tf.itemSurveys(rows, teamId, item, waves) : full;
  const view = tf.viewWindow(own, range, waves);
  const cmp = tf.compareWindow(own, view.ids, compare, waves);
  const history = full.slice(-24);
  const pulses = item ? own.filter(id => !full.includes(id) && ['W1', 'W2'].includes(id)) : [];
  return { view, cmp, history, pulses };
}

export function gapBand(gap: number | null): 'low' | 'below' | 'neutral' | 'above' | 'high' {
  return gap == null ? 'neutral' : gap <= -0.3 + 1e-9 ? 'low' : gap <= -0.05 + 1e-9 ? 'below' : gap >= 0.3 - 1e-9 ? 'high' : gap >= 0.05 - 1e-9 ? 'above' : 'neutral';
}

/** A readable, symmetric scale for score differences, independent of the 1-to-5 score scale. */
export function gapScale(gaps: (number | null)[]) {
  const largest = gaps.reduce<number>((max, gap) => Math.max(max, Math.abs(gap ?? 0)), 0);
  return Math.max(0.1, Math.ceil((largest - 1e-9) * 10) / 10);
}

/** Bar width as a percentage of the full diverging track; zero is the 50% midpoint. */
export function gapBarWidth(gap: number | null, scale: number) {
  if (gap == null || gap === 0 || scale <= 0) return 0;
  return Math.min(50, Math.max(1, Math.abs(gap) / scale * 50));
}

type CyclePlan = { status: string; plan_blocks: { block_id: string; replaced_by_block_id: string | null; decision: string; position: number }[]; events: { block_id: string | null; event_type: string }[] };
export function planSteps(plan: CyclePlan) {
  return plan.plan_blocks.filter(b => b.decision !== 'removed' && !(b.replaced_by_block_id ?? b.block_id).startsWith('FUP_')).sort((a, b) => a.position - b.position).map(b => ({ ...b, effectiveId: b.replaced_by_block_id ?? b.block_id, done: plan.events.some(e => e.block_id === (b.replaced_by_block_id ?? b.block_id) && e.event_type === 'completed') }));
}
export function planCycle(plan: CyclePlan | null) {
  const steps = plan ? planSteps(plan) : [];
  const now = !plan || !['accepted', 'in_progress', 'completed'].includes(plan.status) ? 1 : plan.status === 'completed' ? 4 : steps.length > 0 && steps.every(b => b.done) ? 3 : 2;
  return ['Understand', 'Plan', 'Act', 'Follow-up pulse', 'Learn'].map((name, i) => ({ name, status: i < now ? 'Done' : i === now ? 'Now' : 'Upcoming' }));
}