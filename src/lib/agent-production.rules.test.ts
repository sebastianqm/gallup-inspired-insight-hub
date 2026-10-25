import { describe, expect, it, vi } from 'vitest';
import { guardedProductionCall, isDeployableKey, matchesProductionSchema } from './agent-production.rules';

describe('Production publication/deployment/backup rules', () => {
  it.each(['orchestrator','data','evidence','coach'])('allows the built-in %s to deploy', key => expect(isDeployableKey(key)).toBe(true));
  it('rejects a custom agent without a built-in backup', () => expect(isDeployableKey('acceptance-assistant')).toBe(false));
  const contract={type:'object',required:['route','confidence'],additionalProperties:false,properties:{route:{type:'string',enum:['data','evidence','coach','refuse','clarify']},confidence:{type:'number',minimum:0,maximum:1}}};
  it('rejects content from the routing-only agent',()=>expect(matchesProductionSchema({route:'data',confidence:0.9,answer:'content'},contract)).toBe(false));
  it('rejects malformed or unknown routes',()=>{expect(matchesProductionSchema({route:'delete',confidence:0.9},contract)).toBe(false);expect(matchesProductionSchema({route:'data'},contract)).toBe(false);expect(matchesProductionSchema({route:'data',confidence:2},contract)).toBe(false);});
  it('uses the deployed version without calling backup on success',async()=>{const backup=vi.fn().mockResolvedValue('backup');expect(await guardedProductionCall(async()=>'deployed',backup,async()=>{})).toBe('deployed');expect(backup).not.toHaveBeenCalled();});
  it('uses permanent backup after a provider or validator rejection',async()=>{const record=vi.fn();const custom=vi.fn().mockRejectedValue(new Error('invalid'));const backup=vi.fn().mockResolvedValue('backup');expect(await guardedProductionCall(custom,backup,record)).toBe('backup');expect(custom).toHaveBeenCalledTimes(1);expect(backup).toHaveBeenCalledTimes(1);expect(record).toHaveBeenCalledTimes(1);});
  it('restored builtin mode never invokes a custom model',async()=>{const backup=vi.fn().mockResolvedValue('builtin');expect(await guardedProductionCall(null,backup,async()=>{})).toBe('builtin');expect(backup).toHaveBeenCalledTimes(1);});
  it('logging failure cannot prevent recovery',async()=>expect(await guardedProductionCall(async()=>{throw new Error('timeout');},async()=>'backup',async()=>{throw new Error('logging');})).toBe('backup'));
});