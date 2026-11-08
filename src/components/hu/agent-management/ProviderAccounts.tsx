import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Plus, Pencil, Save, Power, Trash2, Zap, Cloud, Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { saveProviderAccount, setProviderAccountEnabled, deleteProviderAccount, testProviderAccount, setBuiltinConnectionEnabled } from '@/lib/provider-account.functions';
import { visibleConnections } from '@/lib/provider-account.rules';
import type { getAgentsOverview } from '@/lib/agent-management.functions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Pill } from '../kit';
import { Hint } from '../Hint';
type Credential=Awaited<ReturnType<typeof getAgentsOverview>>['credentials'][number];
type ProviderId='openai'|'anthropic'|'google'|'azure';
type Draft={id?:string;provider:ProviderId;label:string;accountType:'personal'|'business';endpoint:string;deployment:string;apiVersion:string};
const providers:{id:ProviderId;name:string;note:string}[]=[
  {id:'azure',name:'Azure AI Foundry',note:'Class / company Azure OpenAI resource'},
  {id:'openai',name:'OpenAI',note:'platform.openai.com key'},
  {id:'anthropic',name:'Anthropic',note:'console.anthropic.com key'},
  {id:'google',name:'Google Gemini',note:'aistudio.google.com key'},
];
const f=(c:Credential,k:string)=>(c as Record<string,unknown>)[k] as string|boolean|null|undefined;
const blank=(provider:ProviderId):Draft=>({provider,label:'',accountType:'business',endpoint:'',deployment:'',apiVersion:''});
export function ProviderAccounts({credentials,refresh}:{credentials:Credential[];refresh:()=>Promise<void>}) {
  const [draft,setDraft]=useState<Draft|null>(null),[busy,setBusy]=useState(false),[toDelete,setToDelete]=useState<Credential|null>(null),[testing,setTesting]=useState(''),[results,setResults]=useState<Record<string,{ok:boolean;message:string}>>({});
  const save=useServerFn(saveProviderAccount),toggle=useServerFn(setProviderAccountEnabled),remove=useServerFn(deleteProviderAccount),test=useServerFn(testProviderAccount),toggleBuiltin=useServerFn(setBuiltinConnectionEnabled);
  async function change(id:string,enabled:boolean) {setBusy(true);try{await toggle({data:{id:id.slice(8),enabled}});await refresh();toast.success(enabled?'Connection enabled':'Connection disabled');}catch(e){toast.error(e instanceof Error?e.message:'Could not update');}finally{setBusy(false);}}
  async function changeBuiltin(enabled:boolean) {setBusy(true);try{await toggleBuiltin({data:{enabled}});await refresh();toast.success(enabled?'Lovable AI enabled':'Lovable AI disabled');}catch(e){toast.error(e instanceof Error?e.message:'Could not update');}finally{setBusy(false);}}
  const [testView,setTestView]=useState<{c:Credential;r?:{ok:boolean;message:string;latencyMs?:number}}|null>(null);
  async function runTest(id:string) {const c=list.find(x=>x.id===id);if(c)setTestView({c});setTesting(id);try{const r=await test({data:{id:id.slice(8)}});setResults(v=>({...v,[id]:r}));setTestView(v=>v&&v.c.id===id?{c:v.c,r}:v);await refresh();}catch(e){const r={ok:false,message:e instanceof Error?e.message:'Test failed'};setTestView(v=>v&&v.c.id===id?{c:v.c,r}:v);}finally{setTesting('');}}
  async function confirmDelete() {if(!toDelete)return;setBusy(true);try{await remove({data:{id:toDelete.id.slice(8)}});setToDelete(null);await refresh();toast.success('Connection deleted');}catch(e){toast.error(e instanceof Error?e.message:'Could not delete');setToDelete(null);}finally{setBusy(false);}}
  const list=visibleConnections(credentials);
  return <section>
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-xl font-bold">Provider connections</h2><Button size="sm" onClick={()=>setDraft(blank('azure'))}><Plus/>Add connection</Button></div>
    <p className="mb-5 text-sm text-muted-foreground">Keys are encrypted on the server and never shown again. After saving, press <b>Test</b>, then pick the connection for an agent with <b>Change AI</b>.</p>
    <div className="grid gap-3 md:grid-cols-2">{list.map(c=>{const r=results[c.id];const last=f(c,'lastTestOk');return<div key={c.id} className="rounded-2xl border bg-card p-4">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="flex items-center gap-2 font-semibold">{f(c,'provider')==='azure'&&<Cloud className="size-4 text-primary"/>}{c.label}</div>
        {f(c,'endpoint')&&<div className="mt-1 break-all text-xs text-muted-foreground">{String(f(c,'endpoint'))}</div>}
        {f(c,'deployment')&&<div className="text-xs text-muted-foreground">Deployment: {String(f(c,'deployment'))}{f(c,'apiVersion')?` · API ${String(f(c,'apiVersion'))}`:' · API v1'}</div>}
      </div><div className="flex shrink-0 flex-wrap justify-end gap-1">
        {!c.managed&&<Hint text={c.id==='lovable'?'Included with the workspace. It can be disabled but not edited or deleted.':'Set up in project settings.'}><span><Pill tone="soft">Built-in</Pill></span></Hint>}
        <Pill tone={c.configured?'ok':'soft'}>{c.managed?(c.configured?'Enabled':'Disabled'):c.id==='lovable'?(c.configured?'Ready':'Disabled'):(c.configured?'Ready':'Not set')}</Pill>
        {c.managed&&last!==null&&last!==undefined&&<Pill tone={last?'ok':'bad'}>{last?'Test passed':'Test failed'}</Pill>}
      </div></div>
      {r&&<p role="status" className={`mt-3 rounded-lg p-2 text-xs ${r.ok?'bg-mint text-mint-foreground':'bg-peach text-peach-foreground'}`}>{r.message}</p>}
      {c.id==='lovable'&&<div className="mt-3 flex flex-wrap gap-1 border-t pt-3">
        <Hint text={c.configured?'Stop agents from choosing Lovable AI. The permanent backup agents keep working.':'Let agents choose Lovable AI again.'}><Button variant="ghost" size="sm" disabled={busy} onClick={()=>void changeBuiltin(!c.configured)}><Power/>{c.configured?'Disable':'Enable'}</Button></Hint>
      </div>}
      {c.managed&&<div className="mt-3 flex flex-wrap gap-1 border-t pt-3">
        <Button size="sm" variant="outline" disabled={!!testing||!c.configured} onClick={()=>void runTest(c.id)}><Zap/>{testing===c.id?'Testing…':'Test'}</Button>
        <Button variant="ghost" size="sm" aria-label={`Edit ${c.label}`} onClick={()=>setDraft({id:c.id.slice(8),provider:f(c,'provider') as ProviderId,label:c.label.replace(/ · (Personal|Business)$/,''),accountType:f(c,'accountType') as Draft['accountType'],endpoint:String(f(c,'endpoint')??''),deployment:String(f(c,'deployment')??''),apiVersion:String(f(c,'apiVersion')??'')})}><Pencil/>Edit</Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={()=>void change(c.id,!c.configured)}><Power/>{c.configured?'Disable':'Enable'}</Button>
        <Button variant="ghost" size="sm" disabled={busy} aria-label={`Delete ${c.label}`} onClick={()=>setToDelete(c)}><Trash2/></Button>
      </div>}
    </div>;})}</div>
    <Dialog open={!!draft} onOpenChange={o=>{if(!o)setDraft(null);}}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>{draft?.id?'Edit connection':'Add connection'}</DialogTitle><DialogDescription>Copy the values from your provider. For the class sandbox, use your group's resource only.</DialogDescription></DialogHeader>{draft&&<form className="space-y-4" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;const key=String(new FormData(form).get('providerKey') ?? '').trim();setBusy(true);try{const az=draft.provider==='azure'?{endpoint:draft.endpoint.trim(),deployment:draft.deployment.trim(),...(draft.apiVersion.trim()?{apiVersion:draft.apiVersion.trim()}:{})}:{};await save({data:{...(draft.id?{id:draft.id}:{}),provider:draft.provider,label:draft.label,accountType:draft.accountType,...az,...(key?{apiKey:key}:{})}});form.reset();setDraft(null);await refresh();toast.success('Connection saved · press Test to check it');}catch(err){toast.error(err instanceof Error?err.message.slice(0,300):'Could not save');}finally{setBusy(false);}}}>
      {!draft.id&&<div className="grid grid-cols-2 gap-2">{providers.map(p=><button type="button" key={p.id} onClick={()=>setDraft({...draft,provider:p.id})} className={`rounded-xl border p-3 text-left text-sm ${draft.provider===p.id?'border-primary bg-mint text-mint-foreground':'hover:bg-muted'}`}><div className="font-semibold">{p.name}</div><div className="text-xs opacity-80">{p.note}</div></button>)}</div>}
      <label className="block text-sm font-semibold">Name<Input aria-label="Connection name" placeholder={draft.provider==='azure'?'GW class sandbox':'Company account'} required value={draft.label} onChange={e=>setDraft({...draft,label:e.target.value})}/></label>
      {draft.provider==='azure'&&<>
        <label className="block text-sm font-semibold">Endpoint<Input aria-label="Azure endpoint" required placeholder="https://<your-resource>.openai.azure.com/" value={draft.endpoint} onChange={e=>setDraft({...draft,endpoint:e.target.value})}/><span className="text-xs font-normal text-muted-foreground">The resource name is already part of this address.</span></label>
        <label className="block text-sm font-semibold">Deployment (model) name<Input aria-label="Azure deployment" required placeholder="gpt-4o-mini" value={draft.deployment} onChange={e=>setDraft({...draft,deployment:e.target.value})}/></label>
        <label className="block text-sm font-semibold">API version (optional)<Input aria-label="Azure API version" placeholder="Leave empty for v1, or e.g. 2024-10-21" value={draft.apiVersion} onChange={e=>setDraft({...draft,apiVersion:e.target.value})}/><span className="text-xs font-normal text-muted-foreground">Use the version from the Chat Completions example in your guide if v1 does not work.</span></label>
      </>}
      <label className="block text-sm font-semibold">Account type<select aria-label="Account type" className="mt-1 w-full rounded-lg border bg-background p-2" value={draft.accountType} onChange={e=>setDraft({...draft,accountType:e.target.value as Draft['accountType']})}><option value="personal">Personal</option><option value="business">Business / class</option></select></label>
      <label className="block text-sm font-semibold">{draft.id?'Replace API key (optional)':'API key'}<Input name="providerKey" aria-label="Provider API key" type="password" autoComplete="new-password" required={!draft.id}/></label>
      <p className="text-xs text-muted-foreground">Encrypted · Developer-only · never shown, exported or put in code. Usage is billed or limited by the provider.</p>
      <Button type="submit" className="w-full" disabled={busy}><Save/>{busy?'Saving…':'Save connection'}</Button></form>}</DialogContent></Dialog>
    <Dialog open={!!testView} onOpenChange={o=>{if(!o)setTestView(null);}}><DialogContent>{testView&&(()=>{const {c,r}=testView;const prov=String(f(c,'provider')??'');const name=providers.find(p=>p.id===prov)?.name??prov;const dep=f(c,'deployment');return<>
      <DialogHeader><DialogTitle>Testing {c.label}</DialogTitle><DialogDescription>{name}{dep?` · ${String(dep)}`:''}</DialogDescription></DialogHeader>
      <ol className="space-y-3 text-sm">
        <li className="rounded-xl border p-3"><div className="font-semibold">1. What we send</div><div className="mt-1 text-muted-foreground">A tiny message asking the AI to reply “ok”, using your saved encrypted key{f(c,'endpoint')?<> to <span className="break-all">{String(f(c,'endpoint'))}</span></>:''}{f(c,'apiVersion')?` (API ${String(f(c,'apiVersion'))})`:''}. Waits up to 30 seconds.</div></li>
        <li className={`rounded-xl p-3 ${!r?'border':r.ok?'bg-mint text-mint-foreground':'bg-peach text-peach-foreground'}`} role="status"><div className="flex items-center gap-2 font-semibold">{!r?<><Loader2 className="size-4 animate-spin"/>2. Waiting for the provider…</>:r.ok?<><CheckCircle2 className="size-4"/>2. Test passed</>:<><XCircle className="size-4"/>2. Test failed</>}</div>{r&&<div className="mt-1">{r.message}</div>}{r?.latencyMs!==undefined&&<div className="mt-1 text-xs opacity-80">Answered in {(r.latencyMs/1000).toFixed(1)} s</div>}</li>
        {r&&<li className="rounded-xl border p-3"><div className="font-semibold">3. Next step</div><div className="mt-1 text-muted-foreground">{r.ok?'This connection is ready. Choose it for an agent with Change AI.':'Fix the details and try again.'}</div></li>}
      </ol>
      {r&&<div className="flex flex-wrap justify-end gap-2">{!r.ok&&<Button variant="outline" onClick={()=>{setTestView(null);setDraft({id:c.id.slice(8),provider:prov as ProviderId,label:c.label.replace(/ · (Personal|Business)$/,''),accountType:f(c,'accountType') as Draft['accountType'],endpoint:String(f(c,'endpoint')??''),deployment:String(f(c,'deployment')??''),apiVersion:String(f(c,'apiVersion')??'')});}}><Pencil/>Edit connection</Button>}<Button variant="outline" disabled={!!testing} onClick={()=>void runTest(c.id)}><Zap/>Test again</Button><Button onClick={()=>setTestView(null)}>Close</Button></div>}
    </>;})()}</DialogContent></Dialog>
    <AlertDialog open={!!toDelete} onOpenChange={o=>{if(!o)setToDelete(null);}}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete {toDelete?.label}?</AlertDialogTitle><AlertDialogDescription>The saved key is removed permanently. Agents using it must switch first. The change is recorded in the history.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e=>{e.preventDefault();void confirmDelete();}}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}
