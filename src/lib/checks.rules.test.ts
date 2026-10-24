import {describe,it,expect} from 'vitest';
import {sanitizeBrowserReport} from './checks.rules';
describe('browser error diagnostics',()=>{
  it('identifies the real Coach cleanup regression',()=>{expect(sanitizeBrowserReport({message:'l is not a function',path:'/coach',stack:'TypeError\n at ChatPanel.tsx:140:2'}).category).toBe('coach_cleanup');});
  it('never persists raw messages, query credentials or stack URLs',()=>{const r=sanitizeBrowserReport({message:'private conversation secret',path:'/coach?token=private',stack:'Error private\n at https://example.com/private/app.js:10:2'});expect(JSON.stringify(r)).not.toContain('private');expect(r.path).toBe('/coach');expect(r.frames).toBe('app.js:10:2');});
});