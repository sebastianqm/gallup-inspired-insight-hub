import { zipSync, unzipSync, strToU8, strFromU8, Unzip, UnzipInflate } from 'fflate';
import { supabaseAdmin as db } from '@/integrations/supabase/client.server';
import { details, audit } from './agent-management.server';
import { packageSchema, validateRelationships, validateArchivePath, checksum, ensureOwned, assertNoSecrets, agentSchema, type AgentPackage } from './agent-management.rules';
import type { Json } from '@/integrations/supabase/types';
const LIMIT=10*1024*1024;
export async function exportAgent(actor:string,id:string,since?:string) {
 const d=await details(actor,id);
 const allEvents=d.events.map(e=>({id:e.id,kind:e.kind,conversation_id:e.conversation_id,execution_id:e.execution_id,version_id:e.version_id,payload:e.payload,created_at:e.created_at}));
 // Incremental packages include dependent records, ensuring all relationships are valid.
 const selected=since?allEvents.filter(e=>e.created_at>=since):allEvents;
 const sourceIds=new Set(d.memory.map(m=>m.source_event_id));
 const events=since?allEvents.filter(e=>selected.includes(e)||sourceIds.has(e.id)||e.kind==='redaction'):allEvents;
 const pkg=validateRelationships(packageSchema.parse({schemaVersion:1,agent:{identifier:d.agent.identifier,name:d.agent.name,description:d.agent.description,responsibilities:d.agent.responsibilities,retentionDays:d.agent.retention_days},configurations:d.versions.filter(v=>v.kind==='configuration').map(v=>({version:v.version,content:v.content,notes:v.notes})),prompts:d.versions.filter(v=>v.kind==='prompt').map(v=>({version:v.version,content:v.content,notes:v.notes})),versionMap:Object.fromEntries(d.versions.map(v=>[v.id,{kind:v.kind,version:v.version}])),conversations:d.conversations.map(c=>({id:c.id,title:c.title,created_at:c.created_at})),events,memory:d.memory.map(m=>({id:m.id,conversation_id:m.conversation_id,source_event_id:m.source_event_id,kind:m.kind,content:m.content,confidence:m.confidence,created_at:m.created_at})),exportedAt:new Date().toISOString(),ownerId:actor}));
 const files:Record<string,Uint8Array>={}; const add=(name:string,v:string)=>{files[`agent-export/${name}`]=strToU8(v);};
 add('configuration/agent.json',JSON.stringify(pkg));add('configuration/model-config.json',JSON.stringify(pkg.configurations));
 add('prompts/prompt-versions.json',JSON.stringify(pkg.prompts));add('prompts/active-prompt.md',String((d.versions.find(v=>v.id===d.publications.find(p=>(p.payload as Record<string,unknown>)['kind']==='prompt')?.version_id)?.content as Record<string,unknown>|undefined)?.['system'] ?? 'No published prompt'));
 const jsonl=(rows:unknown[])=>rows.map(v=>JSON.stringify(v)).join('\n');
 add('history/conversations.jsonl',jsonl(pkg.events.filter(e=>['user_message','assistant_message'].includes(e.kind))));add('history/executions.jsonl',jsonl(pkg.events.filter(e=>e.kind.startsWith('execution_'))));add('history/tool-calls.jsonl',jsonl(pkg.events.filter(e=>e.kind.startsWith('tool_'))));add('memory/memory-records.json',JSON.stringify(pkg.memory));
 const manifest={schemaVersion:1,agentIdentifier:d.agent.identifier,ownerId:actor,exportedAt:pkg.exportedAt,incrementalSince:since ?? null,records:{conversations:pkg.conversations.length,events:pkg.events.length,memory:pkg.memory.length},files:await Promise.all(Object.entries(files).map(async([path,bytes])=>({path,bytes:bytes.length,checksum:await checksum(bytes)})))};
 add('manifest.json',JSON.stringify(manifest));add('metadata/export-manifest.json',JSON.stringify(manifest));
 const total=Object.values(files).reduce((n,v)=>n+v.length,0);if(total>LIMIT)throw new Error('Export exceeds 10 MB. Select an incremental date.');
 const bytes=zipSync(files,{level:6});const job=await db.from('ai_agent_jobs').insert({owner_id:actor,agent_id:id,kind:'export',status:'running',manifest:manifest as Json}).select().single();
 if(job.error||!job.data)throw new Error('Could not create export job.');
 const path=`${actor}/${job.data.id}.zip`;
 try{const upload=await db.storage.from('ai-agent-packages').upload(path,bytes,{contentType:'application/zip'});if(upload.error)throw new Error('Package upload failed.');const signed=await db.storage.from('ai-agent-packages').createSignedUrl(path,300);if(signed.error)throw new Error('Could not create a temporary download.');await db.from('ai_agent_jobs').update({status:'completed',storage_path:path,finished_at:new Date().toISOString()}).eq('id',job.data.id);await audit(actor,id,'export',{jobId:job.data.id,eventCount:events.length});return{url:signed.data.signedUrl,jobId:job.data.id,manifest};}catch(e){await db.from('ai_agent_jobs').update({status:'failed',error:'Export could not complete',finished_at:new Date().toISOString()}).eq('id',job.data.id);throw e;}
}
export async function readPackage(actor:string,base64:string) {
 const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));if(bytes.length>LIMIT)throw new Error('Package exceeds 10 MB.');
 // Inspect central directory bounds before decompression to reject ZIP bombs.
 let total=0,count=0;const view=new DataView(bytes.buffer);
 for(let i=0;i+46<=bytes.length;i++){if(view.getUint32(i,true)!==0x02014b50)continue;const size=view.getUint32(i+24,true);const names=view.getUint16(i+28,true),extra=view.getUint16(i+30,true),comment=view.getUint16(i+32,true);if(size===0xffffffff)throw new Error('ZIP64 packages are unsupported.');total+=size;count++;if(total>LIMIT||count>30)throw new Error('Decompressed package exceeds limits.');validateArchivePath(strFromU8(bytes.slice(i+46,i+46+names)));i+=45+names+extra+comment;}
 if(!count)throw new Error('Invalid ZIP package.');
 const files=unzipSync(bytes);for(const path of Object.keys(files))validateArchivePath(path);
 const manifestFile=files['agent-export/manifest.json'];const packageFile=files['agent-export/configuration/agent.json'];if(!manifestFile||!packageFile)throw new Error('Missing manifest or configuration.');
 const manifest=JSON.parse(strFromU8(manifestFile)) as {schemaVersion:number;ownerId:string;files:{path:string;bytes:number;checksum:string}[]};
 if(manifest.schemaVersion!==1)throw new Error('Unsupported package schema.');ensureOwned(manifest.ownerId,actor);
 const allowed=new Set(['agent-export/manifest.json','agent-export/metadata/export-manifest.json',...manifest.files.map(f=>f.path)]);if(Object.keys(files).some(p=>!allowed.has(p)))throw new Error('Unlisted archive files.');
 for(const f of manifest.files){validateArchivePath(f.path);const data=files[f.path];if(!data||data.length!==f.bytes||await checksum(data)!==f.checksum)throw new Error('Package checksum mismatch.');}
 const pkg=validateRelationships(packageSchema.parse(JSON.parse(strFromU8(packageFile))));ensureOwned(pkg.ownerId,actor);
 const conflicts=await db.from('ai_agents').select('id,name,environment,created_by').eq('identifier',pkg.agent.identifier);
 if(conflicts.error)throw new Error('Could not inspect conflicts.');
 return{pkg,preview:{identifier:pkg.agent.identifier,name:pkg.agent.name,versions:pkg.prompts.length+pkg.configurations.length,conversations:pkg.conversations.length,events:pkg.events.length,memory:pkg.memory.length,conflicts:conflicts.data ?? []}};
}
export async function importPackage(actor:string,base64:string,identifier:string,restoreId?:string) {
 const {pkg}=await readPackage(actor,base64);agentSchema.parse({...pkg.agent,identifier});
 const result=await db.rpc('ai_agent_import_package',{p_actor:actor,p_package:pkg as unknown as Json,p_identifier:identifier,p_restore:restoreId ?? '00000000-0000-0000-0000-000000000000'});
 if(result.error)throw new Error('Import failed. Use a unique identifier or your own Testing agent.');return{agentId:String(result.data)};
}
