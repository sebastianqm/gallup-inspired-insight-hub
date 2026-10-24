import { describe,it,expect } from 'vitest';
import { zipSync,strToU8 } from 'fflate';
import { unpackBounded } from './agent-package-codec';
import { validateRelationships,defaultConfiguration,type AgentPackage } from './agent-management.rules';
const id='10000000-0000-4000-8000-000000000001';
const pkg:AgentPackage={schemaVersion:1,agent:{identifier:'safe-agent',name:'Safe',description:'',responsibilities:'',retentionDays:90},configurations:[{version:1,content:defaultConfiguration,notes:''}],prompts:[{version:1,content:{system:'Safe prompt',developer:'',templates:''},notes:''}],conversations:[{id,title:'Test',created_at:'2026-10-24T00:00:00Z'}],events:[{id:1,kind:'user_message',conversation_id:id,execution_id:null,version_id:null,payload:{content:'test'},created_at:'2026-10-24T00:00:00Z'}],memory:[{id,conversation_id:id,source_event_id:1,kind:'summary',content:'test',confidence:'unverified',created_at:'2026-10-24T00:00:00Z'}],versionMap:{},ownerId:id,exportedAt:'2026-10-24T00:00:00Z'};
describe('Portable agent packages',()=>{
 it('preserves valid conversation and memory relationships',()=>expect(validateRelationships(pkg).memory[0]?.source_event_id).toBe(1));
 it('rejects a memory without source history',()=>expect(()=>validateRelationships({...pkg,events:[]})).toThrow('Missing memory source'));
 it('rejects cross-conversation references',()=>expect(()=>validateRelationships({...pkg,conversations:[]})).toThrow('Missing conversation'));
 it('rejects unpublished missing version relationships',()=>expect(()=>validateRelationships({...pkg,events:pkg.events.map(e=>({...e,version_id:id}))})).toThrow('Missing prompt/configuration'));
 it('rejects path traversal during decompression',()=>expect(()=>unpackBounded(zipSync({'agent-export/../../unsafe.txt':strToU8('test')}))).toThrow('Unsafe archive path'));
 it('rejects ZIP bombs while streaming decompression',()=>expect(()=>unpackBounded(zipSync({'agent-export/large.txt':new Uint8Array(11*1024*1024)}))).toThrow('Decompressed package exceeds'));
 it('reads safe portable files',()=>expect(new TextDecoder().decode(unpackBounded(zipSync({'agent-export/configuration/agent.json':strToU8('{}')}))['agent-export/configuration/agent.json'])).toBe('{}'));
});
