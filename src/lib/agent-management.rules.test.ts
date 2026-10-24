import { describe, it, expect } from 'vitest';
import { assertNoSecrets, defaultConfiguration, ensureOwned, validateArchivePath, validateCapabilities, visibleEvents, promptDiff } from './agent-management.rules';
import { hasAccess } from './access.rules';
describe('AI agent governance', () => {
  it('allows only developer management, never role overrides', () => { expect(hasAccess('developer','module:agents')).toBe(true); for (const role of ['manager','hr','employee'] as const) expect(hasAccess(role,'module:agents',{'module:agents':true})).toBe(false); });
  it('disabled developers cannot manage agents', () => expect(hasAccess('developer','module:agents',{},false)).toBe(false));
  it('module denial prevents developer access', () => expect(hasAccess('developer','module:agents',{'module:agents':false})).toBe(false));
  it('rejects other user history', () => { expect(() => ensureOwned('owner','other')).toThrow(); expect(() => ensureOwned('owner','owner')).not.toThrow(); });
  it('validates provider model compatibility', () => { expect(validateCapabilities(defaultConfiguration).model).toBe('openai/gpt-6-astra'); expect(() => validateCapabilities({...defaultConfiguration,provider:'anthropic'})).toThrow(); });
  it('rejects mismatched credentials', () => expect(() => validateCapabilities({...defaultConfiguration,credential:'anthropic-primary'})).toThrow());
  it('rejects unsupported temperature', () => expect(() => validateCapabilities({...defaultConfiguration,temperature:0.5})).toThrow());
  it('excludes secret fields in packages', () => { expect(() => assertNoSecrets({nested:{password:'hidden'}})).toThrow(); expect(() => assertNoSecrets({credential:'lovable'})).not.toThrow(); });
  it('rejects archive traversal', () => { expect(() => validateArchivePath('agent-export/../../secret')).toThrow(); expect(() => validateArchivePath('agent-export/prompts/active.md')).not.toThrow(); });
  it('applies explicit redaction without mutating the raw record', () => { const events=[{id:1,kind:'user_message',payload:{content:'private'},created_at:'now'},{id:2,kind:'redaction',payload:{eventId:1},created_at:'now'}]; expect(visibleEvents(events)[0]?.payload).toEqual({redacted:true}); expect(events[0]?.payload.content).toBe('private'); });
  it('computes line comparisons', () => expect(promptDiff('one\ntwo','one\nthree')[1]?.changed).toBe(true));
});