import { beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultConfiguration } from './agent-management.rules';
const mocks = vi.hoisted(() => ({ responses: [] as unknown[], builtin: vi.fn(), generate: vi.fn(), inserts: vi.fn() }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { from: () => {
  const chain: Record<string, unknown> = {};
  for (const key of ['select','eq','in','order','limit','contains']) chain[key] = () => chain;
  chain['maybeSingle'] = () => Promise.resolve({ data: mocks.responses.shift() });
  chain['then'] = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: mocks.responses.shift() }).then(resolve);
  chain['insert'] = mocks.inserts;
  return chain;
} } }));
vi.mock('./agent-management.server', () => ({ agentRecord: vi.fn(), audit: vi.fn() }));
vi.mock('./usage.server', () => ({ meteredLlm: () => mocks.builtin, meterCall: (_ctx: unknown, _agent: string, _provider: string, call: () => unknown) => call() }));
vi.mock('ai', () => ({ generateText: mocks.generate }));
vi.mock('./agent-execution.server', () => ({ providerModel: () => ({ model: 'test' }), configuredKey: () => 'test-only' }));
vi.mock('./provider-account.server', () => ({ resolveProviderCredential: vi.fn() }));
import { productionLlm, liveAgent, deployToProduction } from './agent-production.server';
import { agentRecord } from './agent-management.server';
const contract = {name:'answer',schema:{type:'object',required:['answer'],properties:{answer:{type:'string'}},additionalProperties:false}};
const messages = [{role:'system' as const,content:'Fixed privacy rules'}, {role:'user' as const,content:'Question'}];
function deployment(key: string) {
  mocks.responses.push({ mode:'custom',agent_id:'a',prompt_version_id:'p',config_version_id:'c' },{ status:'active',builtin_key:key },[
    {id:'p',kind:'prompt',content:{system:'Custom style'}},{id:'c',kind:'configuration',content:defaultConfiguration},
  ]);
}
beforeEach(() => { mocks.responses.length=0;vi.clearAllMocks();mocks.builtin.mockResolvedValue({text:'{"answer":"backup"}',model:'builtin'});mocks.generate.mockResolvedValue({text:'{"answer":"custom"}',usage:{inputTokens:10,outputTokens:5},response:{modelId:'returned-model'}});mocks.inserts.mockResolvedValue({error:null}); });
describe('Real production model boundary',()=>{
  it.each(['data','evidence','coach'] as const)('applies the fixed contract to each deployed %s version',async key=>{
    deployment(key);const runtime=await productionLlm(key);expect(await runtime.call(messages,contract)).toMatchObject({model:'deployed:openai:returned-model'});
    expect(mocks.generate.mock.calls[0]?.[0].system).toContain('Fixed privacy rules');expect(mocks.generate.mock.calls[0]?.[0].system).toContain('Custom style');expect(mocks.builtin).not.toHaveBeenCalled();
  });
  it('falls back immediately when a deployed Coach returns an invalid contract',async()=>{
    deployment('coach');mocks.generate.mockResolvedValue({text:'{"unsafe":"content"}',usage:{},response:{}});const runtime=await productionLlm('coach');expect(await runtime.call(messages,contract)).toMatchObject({model:'builtin'});expect(mocks.inserts).toHaveBeenCalledTimes(1);
  });
  it('a semantic validator rejection switches all remaining calls to backup',async()=>{
    deployment('coach');const runtime=await productionLlm('coach');await runtime.call(messages,contract);expect(await runtime.reject()).toBe(true);expect(await runtime.call(messages,contract)).toMatchObject({model:'builtin'});expect(mocks.generate).toHaveBeenCalledTimes(1);
  });
  it('never uses a deployment belonging to another agent key',async()=>{
    mocks.responses.push({mode:'custom',agent_id:'a',prompt_version_id:'p',config_version_id:'c'},{status:'active',builtin_key:'data'});expect(await liveAgent('coach')).toBeNull();expect(mocks.generate).not.toHaveBeenCalled();
  });
  it('rejects published pointers with wrong version kinds before writing a deployment',async()=>{
    vi.mocked(agentRecord).mockResolvedValue({builtin_key:'coach',status:'active'} as Awaited<ReturnType<typeof agentRecord>>);
    mocks.responses.push([{version_id:'p'}],[{version_id:'c'}],[{id:'p',kind:'configuration',content:{system:'Custom'}},{id:'c',kind:'prompt',content:defaultConfiguration}]);
    await expect(deployToProduction('dev','a')).rejects.toThrow('published versions are invalid');expect(mocks.inserts).not.toHaveBeenCalled();
  });
});