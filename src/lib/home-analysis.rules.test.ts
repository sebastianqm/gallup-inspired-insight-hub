import { describe, it, expect } from 'vitest';
import { gapBand, gapBarWidth, gapScale, planCycle, planSteps, trendWindows } from './home-analysis.rules';
import { ITEM_IDS, type ScoreRow } from './timeframe.rules';

describe('Home analysis rules', () => {
  const waves = [{ wave_id: 'H1', wave_date: '2026-01-02' }, { wave_id: 'W0', wave_date: '2026-02-02' }, { wave_id: 'W1', wave_date: '2026-03-30' }, { wave_id: 'W2', wave_date: '2026-05-11' }];
  const rows: ScoreRow[] = waves.flatMap(w => (w.wave_id.startsWith('W') && w.wave_id !== 'W0' ? ['Q04'] : ITEM_IDS).map(item_id => ({ team_id: 'T1', wave_id: w.wave_id, item_id, respondents: 8, mean_score: 3.7, favorable_pct: 60, suppressed: false })));
  it('all-12 latest uses baseline, never an item-only pulse', () => {
    expect(trendWindows(rows, 'T1', waves, null, 'latest', 'previous').view.ids).toEqual(['W0']);
  });
  it('every item uses the same latest full-survey and comparison windows as all 12', () => {
    const shared = trendWindows(rows, 'T1', waves, null, 'latest', 'previous');
    for (const item of ITEM_IDS) {
      const t = trendWindows(rows, 'T1', waves, item, 'latest', 'previous');
      expect(t.view.ids).toEqual(shared.view.ids);
      expect(t.cmp.ids).toEqual(shared.cmp.ids);
    }
    expect(shared.view.ids).toEqual(['W0']);
    expect(shared.cmp.ids).toEqual(['H1']);
    expect(trendWindows(rows, 'T1', waves, 'Q04', 'latest', 'previous').pulses).toEqual(['W1', 'W2']);
  });
  it('suppressed pulses disappear from the plot without changing the shared window', () => {
    const t = trendWindows(rows.map(r => r.wave_id === 'W2' ? { ...r, suppressed: true } : r), 'T1', waves, 'Q04', 'latest', 'previous');
    expect(t.view.ids).toEqual(['W0']);
    expect(t.pulses).toEqual(['W1']);
  });
  it('insufficient full-survey history remains unavailable rather than silently changing comparison', () => {
    expect(trendWindows(rows, 'T1', waves, 'Q04', '6', 'last_year').cmp.available).toBe(false);
  });
  it('five gap bands honor minus and plus 0.3 boundaries', () => {
    expect([-0.3, -0.1, 0, 0.1, 0.3].map(gapBand)).toEqual(['low', 'below', 'neutral', 'above', 'high']);
  });
  it('gap scale fits the largest difference on a symmetric tenth-point axis', () => {
    expect(gapScale([-0.24, 0.27, null])).toBe(0.3);
    expect(gapScale([0, null])).toBe(0.1);
  });
  it('gap bars use half the track at the scale boundary and keep small differences visible', () => {
    expect(gapBarWidth(-0.24, 0.3)).toBe(40);
    expect(gapBarWidth(0.3, 0.3)).toBe(50);
    expect(gapBarWidth(0.01, 0.3)).toBeCloseTo(1.6667);
    expect(gapBarWidth(0, 0.3)).toBe(0);
  });
  const plan = { status: 'accepted', plan_blocks: [{ block_id: 'B1', replaced_by_block_id: 'B2', decision: 'kept', position: 1 }, { block_id: 'B3', replaced_by_block_id: null, decision: 'removed', position: 2 }], events: [] as { block_id: string; event_type: string }[] };
  it('accepted and in-progress plans are in Act', () => {
    for (const status of ['accepted', 'in_progress']) expect(planCycle({ ...plan, status })[2]?.status).toBe('Now');
  });
  it('all live effective blocks done moves to Follow-up pulse', () => {
    const done = { ...plan, events: [{ block_id: 'B2', event_type: 'completed' }] };
    expect(planSteps(done)).toHaveLength(1); expect(planCycle(done)[3]?.status).toBe('Now');
  });
  it('completed plan moves to Learn', () => { expect(planCycle({ ...plan, status: 'completed' })[4]?.status).toBe('Now'); });
  it('legacy follow-up pulse is a cycle stage, never an activity block', () => {
    expect(planSteps({ ...plan, plan_blocks: [...plan.plan_blocks, { block_id: 'FUP_01', replaced_by_block_id: null, decision: 'kept', position: 3 }] })).toHaveLength(1);
  });
  it('no plan moves to Plan', () => { expect(planCycle(null)[1]?.status).toBe('Now'); });
});