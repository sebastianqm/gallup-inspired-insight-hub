import { describe,it,expect } from 'vitest';
import { assertAccountProvider, safeAccount, providerAccountSchema } from './provider-account.rules';
import { configurationSchema, defaultConfiguration, validateCapabilities } from './agent-management.rules';
describe('provider accounts',()=>{
 it('rejects wrong provider even with a saved account reference',()=>expect(()=>assertAccountProvider('openai','anthropic',true)).toThrow('does not match'));
 it('disabled accounts cannot execute',()=>expect(()=>assertAccountProvider('openai','openai',false)).toThrow('disabled'));
 it('only returns account metadata, never ciphertext or key',()=>{const row={id:'a',provider:'openai',label:'Company',account_type:'business',enabled:true,credential_ciphertext:'private',apiKey:'private'};expect(safeAccount(row)).toEqual({id:'account:a',provider:'openai',label:'Company · Business',configured:true,accountType:'business',managed:true,endpoint:null,deployment:null,apiVersion:null,lastTestOk:null,lastTestAt:null});expect(JSON.stringify(safeAccount(row))).not.toContain('private');});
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

import { azureTarget, isAllowedAzureEndpoint, providerAccountSchema as azSchema } from './provider-account.rules';
describe('Azure AI Foundry connections', () => {
  it('uses the v1 OpenAI path by default', () => { expect(azureTarget('https://gw-team.openai.azure.com/','gpt-4o-mini')).toEqual({baseURL:'https://gw-team.openai.azure.com/openai/v1',query:{}}); });
  it('uses the deployment path with a dated api-version', () => { expect(azureTarget('https://gw-team.openai.azure.com','gpt-4o','2024-10-21')).toEqual({baseURL:'https://gw-team.openai.azure.com/openai/deployments/gpt-4o',query:{'api-version':'2024-10-21'}}); });
  it('keeps a full Foundry models endpoint as given', () => { expect(azureTarget('https://x.services.ai.azure.com/models','m','2024-05-01-preview').baseURL).toBe('https://x.services.ai.azure.com/models'); });
  it('only sends keys to https Azure hosts', () => { expect(isAllowedAzureEndpoint('https://a.openai.azure.com')).toBe(true); expect(isAllowedAzureEndpoint('http://a.openai.azure.com')).toBe(false); expect(isAllowedAzureEndpoint('https://evil.com/a.openai.azure.com')).toBe(false); expect(isAllowedAzureEndpoint('https://openai.azure.com.evil.com')).toBe(false); });
  it('requires endpoint and deployment for Azure', () => { expect(azSchema.safeParse({provider:'azure',label:'GW',accountType:'business'}).success).toBe(false); expect(azSchema.safeParse({provider:'azure',label:'GW',accountType:'business',endpoint:'https://a.openai.azure.com/',deployment:'gpt-4o-mini'}).success).toBe(true); });
});
