import { describe, expect, it } from 'vitest';
import { effectiveAgentMode, summarizeAgentTokens, type TokenRow } from './agent-live.rules';
const row: TokenRow = { agent:'coach',input_tokens:100,output_tokens:25,cached_tokens:50,status:'completed',created_at:'2026-10-25',model:'actual-model' };
describe('Live agent consumption',()=>{
  it('totals input and output without counting cached input twice',()=>expect(summarizeAgentTokens([row],'coach')).toMatchObject({input:100,output:25,cached:50,total:125,calls:1}));
  it('keeps consumption separated by agent',()=>expect(summarizeAgentTokens([row,{...row,agent:'data',input_tokens:999}],'coach').total).toBe(125));
  it('marks missing token reports instead of claiming complete zero usage',()=>expect(summarizeAgentTokens([{...row,input_tokens:null,output_tokens:null,status:'failed'}],'coach')).toMatchObject({total:0,unreported:1,failed:1}));
  it('shows default for builtin mode',()=>expect(effectiveAgentMode('builtin',false)).toEqual({mode:'default',unavailableDeployment:false}));
  it('shows default when a deployed version cannot run',()=>expect(effectiveAgentMode('custom',false)).toEqual({mode:'default',unavailableDeployment:true}));
  it('shows deployed only when a pinned live version is available',()=>expect(effectiveAgentMode('custom',true).mode).toBe('deployed'));
});