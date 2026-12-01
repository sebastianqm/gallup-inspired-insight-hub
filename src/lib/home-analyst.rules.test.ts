import { describe, expect, it } from 'vitest';
import { buildAnswer, detectIntent, type AnalystInput } from './home-analyst.rules';
import * as tf from './timeframe.rules';
const items = tf.ITEM_IDS.map(id => ({ id, name:id === 'Q04' ? 'Recent recognition' : `Item ${id}` }));
const waves = [{ wave_id:'H202601',wave_date:'2026-01-02' },{ wave_id:'W0',wave_date:'2026-02-02' },{ wave_id:'W1',wave_date:'2026-03-30' },{ wave_id:'W2',wave_date:'2026-05-11' }];
const rows: tf.ScoreRow[] = ['A','B','C'].flatMap(team_id => ['H202601','W0'].flatMap(wave_id => tf.ITEM_IDS.map(item_id => ({ team_id,wave_id,item_id,respondents:8,mean_score:team_id !== 'A' ? 4 : item_id === 'Q04' ? (wave_id === 'W0' ? 3 : 3.2) : item_id === 'Q11' ? 2.8 : 4.2, favorable_pct:60,suppressed:false }))));
rows.push(...['W1','W2'].map((wave_id,i) => ({ team_id:'A',wave_id,item_id:'Q04',respondents:8,mean_score:3.1+i*0.2,favorable_pct:60,suppressed:false })));
const base: AnalystInput = { question:'What changed?',items,rows,teamId:'A',waves,view:tf.viewWindow(['H202601','W0'],'latest',waves),cmp:tf.compareWindow(['H202601','W0'],['W0'],'previous',waves),bench:{ key:'company',label:'Company overall',short:'Company',available:true,reason:null,teamIds:['A','B','C'] },focus:'Q04',blocks:[{q12_item:'Q04',title:'Recognition circle'}],plan:{number:2,focus:'Q04'} };
describe('Home analyst intent rules', () => {
  it.each([
    ['Is Plan #2 working?','plan'],['¿Funciona el plan?','plan'],['Show the pulses','plan'],
    ['Tell me about Q7','item'],['Why is Q07 down?','item'],['Recent recognition','item'],
    ['How do we compare with company?','compare'],['Comparar con la empresa','compare'],
    ['Strengths to protect','strengths'],['Nuestras fortalezas','strengths'],
    ['Where should I start?','priority'],['¿Dónde empezar?','priority'],
    ['What changed most?','movers'],['¿Qué cambió y bajó?','movers'],['¿Qué subió?','movers'],['¿Por qué cayó?','movers'],['¿Está funcionando?','plan'],
    ['What is the weather?','fallback'],['Q99','fallback'],
  ] as const)('%s -> %s',(q,intent) => expect(detectIntent(q,items).intent).toBe(intent));
  it('normalizes Q7 to Q07',() => expect(detectIntent('Q7',items).item).toBe('Q07'));
});
describe('Home analyst answer calculations',() => {
  it('uses the current window, change and gap for an item',() => {
    const a = buildAnswer({...base,question:'Q4'});
    expect(a.bars[0]?.value).toBe(3);
    expect(a.bars[1]?.value).toBeCloseTo(11/3);
    expect(a.facts.change).toBeCloseTo(-0.2);
    expect(a.facts.gap).toBeCloseTo(-2/3);
    expect(a.facts.approved).toEqual(['Recognition circle']);
    expect(a.actions[1]?.item).toBe('Q04');
  });
  it('uses Gallup lower-half priority even when Q11 is lower',() => {
    const a = buildAnswer({...base,question:'Where should I start?'});
    expect(a.actions[0]?.item).toBe('Q04');
    expect(a.bars.map(b => b.label.slice(0,3))).toEqual(['Q04','Q01','Q02','Q03','Q05','Q06']);
  });
  it('counts ±0.02 movers and plots actual changes',() => {
    const a = buildAnswer(base);
    expect(a.facts.up).toBe(0); expect(a.facts.down).toBe(1);
    expect(a.bars.find(b => b.label.startsWith('Q04'))?.value).toBeCloseTo(-0.2);
  });
  it('counts below -0.05 gaps and averages gaps by pyramid level',() => {
    const a = buildAnswer({...base,question:'compare'});
    expect(a.facts.below).toBe(2);
    expect(a.bars.find(b => b.label === 'Individual')?.value).toBeCloseTo(-1/15);
  });
  it('returns three highest items with lower-id tie break',() => {
    const a = buildAnswer({...base,question:'strengths'});
    expect(a.bars.map(b => b.label.slice(0,3))).toEqual(['Q01','Q02','Q03']);
    expect(a.bars.every(b => b.value === 4.2)).toBe(true);
  });
  it('uses baseline and each pulse, not a full-survey average',() => {
    const a = buildAnswer({...base,question:'Is the plan working?'});
    expect(a.bars.map(b => b.value)).toEqual([3,3.1,3.3000000000000003]);
    expect(a.waveIds).toEqual(['W0','W1','W2']);
    expect(a.facts.change).toBeCloseTo(0.3);
    expect(a.early).toBe(true);
  });
  it('does not invent a running plan',() => {
    const a = buildAnswer({...base,question:'plan',plan:null});
    expect(a.bars).toEqual([]);
    expect(a.facts.item).toBeNull();
  });
  it('skips suppressed observations including pulses',() => {
    const a = buildAnswer({...base,question:'plan',rows:rows.map(r => r.team_id === 'A' && r.wave_id === 'W2' ? {...r,suppressed:true} : r)});
    expect(a.bars.map(b => b.value)).toEqual([3,3.1]);
    expect(a.waveIds).not.toContain('W2');
  });
  it('does not fabricate comparison numbers when history is missing',() => {
    const cmp = tf.compareWindow(['W0'],['W0'],'previous',waves);
    const a = buildAnswer({...base,cmp});
    expect(a.bars).toEqual([]);
    expect(a.actions).toEqual([]);
  });
  it('changes values when the range changes',() => {
    const a = buildAnswer({...base,question:'Q04',view:tf.viewWindow(['H202601','W0'],'3',waves)});
    expect(a.bars[0]?.value).toBe(3.1);
  });
  it('honors benchmark off',() => {
    const a = buildAnswer({...base,question:'compare',bench:{...base.bench,key:'off',teamIds:[]}});
    expect(a.bars).toEqual([]);
    expect(a.sql).not.toContain("'B'");
  });
  it('SQL provenance uses real team, item and wave IDs with safe quoting',() => {
    const a = buildAnswer({...base,teamId:"A'X"});
    // A quoted unknown team has no reportable results, and no source query is fabricated.
    expect(a.respondents).toBeNull();
    const real = buildAnswer(base);
    expect(real.sql).toContain("'A'");
    expect(real.sql).toContain("'Q04'");
    expect(real.sql).toContain("'H202601'");
    expect(real.sql).toContain('suppressed IS NOT TRUE');
    expect(real.respondents).toBe(8);
  });
});
