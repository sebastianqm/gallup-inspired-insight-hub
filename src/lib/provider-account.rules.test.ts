import { describe,it,expect } from 'vitest';
import { assertAccountProvider, safeAccount, providerAccountSchema } from './provider-account.rules';
import { configurationSchema, defaultConfiguration, validateCapabilities } from './agent-management.rules';
describe('provider accounts',()=>{
 it('rejects wrong provider even with a saved account reference',()=>expect(()=>assertAccountProvider('openai','anthropic',true)).toThrow('does not match'));
 it('disabled accounts cannot execute',()=>expect(()=>assertAccountProvider('openai','openai',false)).toThrow('disabled'));
 it('only returns account metadata, never ciphertext or key',()=>{const row={id:'a',provider:'openai',label:'Company',account_type:'business',enabled:true,credential_ciphertext:'private',apiKey:'private'};expect(safeAccount(row)).toEqual({id:'account:a',provider:'openai',label:'Company · Business',configured:true,accountType:'business',managed:true});});
 it('accepts personal and business accounts',()=>{for(const accountType of ['personal','business'])expect(providerAccountSchema.safeParse({provider:'openai',label:'My account',accountType}).success).toBe(true);});
 it('accepts opaque account references but rejects raw credential text in configurations',()=>{expect(validateCapabilities(configurationSchema.parse({...defaultConfiguration,credential:'account:00000000-0000-0000-0000-000000000001'})).credential).toContain('account:');expect(configurationSchema.safeParse({...defaultConfiguration,credential:'a-raw-provider-key'}).success).toBe(false);});
});import { visibleConnections, agentsUsingAccount } from './provider-account.rules';
describe('provider connection list', () => {
  it('hides unconfigured built-in placeholders but keeps Lovable AI and saved accounts', () => {
    const list = [{ id: 'lovable', configured: true }, { id: 'openai-primary', configured: false }, { id: 'anthropic-primary', configured: true }, { id: 'account:x', configured: false, managed: true }];
    expect(visibleConnections(list).map(c => c.id)).toEqual(['lovable', 'anthropic-primary', 'account:x']);
  });
  it('blocks deleting an account used by a published configuration', () => {
    expect(agentsUsingAccount('a1', [{ agentName: 'Coach', credential: 'account:a1' }, { agentName: 'Data', credential: 'lovable' }])).toEqual(['Coach']);
    expect(agentsUsingAccount('a1', [{ agentName: 'Data', credential: 'lovable' }])).toEqual([]);
  });
});
