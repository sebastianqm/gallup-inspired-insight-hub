import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { Plus, Pencil, Save, Power, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { saveProviderAccount, setProviderAccountEnabled, deleteProviderAccount } from '@/lib/provider-account.functions';
import { visibleConnections } from '@/lib/provider-account.rules';
import type { getAgentsOverview } from '@/lib/agent-management.functions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Pill } from '../kit';
import { Hint } from '../Hint';
type Credential=Awaited<ReturnType<typeof getAgentsOverview>>['credentials'][number];
type Draft={id?:string;provider:'openai'|'anthropic'|'google';label:string;accountType:'personal'|'business'};
export function ProviderAccounts({credentials,refresh}:{credentials:Credential[];refresh:()=>Promise<void>}) {
  const [draft,setDraft]=useState<Draft|null>(null),[busy,setBusy]=useState(false),[toDelete,setToDelete]=useState<Credential|null>(null);
  const save=useServerFn(saveProviderAccount),toggle=useServerFn(setProviderAccountEnabled),remove=useServerFn(deleteProviderAccount);
  async function change(id:string,enabled:boolean) {setBusy(true);try{await toggle({data:{id:id.slice(8),enabled}});await refresh();toast.success(enabled?'Account enabled':'Account disabled');}catch(e){toast.error(e instanceof Error?e.message:'Could not update account');}finally{setBusy(false);}}
  async function confirmDelete() {if(!toDelete)return;setBusy(true);try{await remove({data:{id:toDelete.id.slice(8)}});setToDelete(null);await refresh();toast.success('Account deleted');}catch(e){toast.error(e instanceof Error?e.message:'Could not delete account');setToDelete(null);}finally{setBusy(false);}}
  const list=visibleConnections(credentials);
  return <section>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-xl font-bold">Provider connections</h2><Button size="sm" variant="outline" onClick={()=>setDraft({provider:'openai',label:'',accountType:'business'})}><Plus/>Add account</Button></div>
    {list.map(c=><div key={c.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-4">
      <span className="text-sm font-semibold">{c.label}</span>
      <div className="flex items-center gap-2">
        {!c.managed&&<Hint text={c.id==='lovable'?'Included with the workspace. It cannot be edited or deleted.':'Set up in project settings. Add your own account here to edit or delete it.'}><span><Pill tone="soft">Built-in</Pill></span></Hint>}
        <Pill tone={c.configured?'ok':'soft'}>{c.managed?(c.configured?'Enabled':'Disabled'):(c.configured?'Configured':'Not configured')}</Pill>
        {c.managed&&<>
          <Button variant="ghost" size="icon" aria-label={`Edit ${c.label}`} help="Update the name or replace the key. The saved key is never displayed." onClick={()=>setDraft({id:c.id.slice(8),provider:c.provider as Draft['provider'],label:c.label.replace(/ · (Personal|Business)$/,''),accountType:c.accountType as Draft['accountType']})}><Pencil/></Button>
          <Button variant="ghost" size="icon" disabled={busy} aria-label={`${c.configured?'Disable':'Enable'} ${c.label}`} help={c.configured?'Disable this account':'Enable this account'} onClick={()=>void change(c.id,!c.configured)}><Power/></Button>
          <Button variant="ghost" size="icon" disabled={busy} aria-label={`Delete ${c.label}`} help="Delete this account and its saved key" onClick={()=>setToDelete(c)}><Trash2/></Button>
        </>}
      </div>
    </div>)}
    {!list.some(c=>c.managed)&&<p className="mt-3 text-xs text-muted-foreground">No own accounts yet. Use Add account to connect a personal or business API key.</p>}
    <Dialog open={!!draft} onOpenChange={o=>{if(!o)setDraft(null);}}><DialogContent><DialogHeader><DialogTitle>{draft?.id?'Edit provider account':'Add provider account'}</DialogTitle></DialogHeader>{draft&&<form className="space-y-4" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;const key=String(new FormData(form).get('providerKey') ?? '').trim();form.reset();setBusy(true);try{await save({data:{...draft,...(key?{apiKey:key}:{})}});setDraft(null);await refresh();toast.success('Provider account saved');}catch(err){toast.error(err instanceof Error?err.message:'Could not save account');}finally{setBusy(false);}}}><label className="block text-sm font-semibold">Account name<Input aria-label="Provider account name" required value={draft.label} onChange={e=>setDraft({...draft,label:e.target.value})}/></label><label className="block text-sm font-semibold">Provider<select aria-label="Account provider" disabled={!!draft.id} className="mt-1 w-full rounded-lg border bg-background p-2" value={draft.provider} onChange={e=>setDraft({...draft,provider:e.target.value as Draft['provider']})}>{['openai','anthropic','google'].map(p=><option key={p}>{p}</option>)}</select></label><label className="block text-sm font-semibold">Account type<select aria-label="Account type" className="mt-1 w-full rounded-lg border bg-background p-2" value={draft.accountType} onChange={e=>setDraft({...draft,accountType:e.target.value as Draft['accountType']})}><option value="personal">Personal</option><option value="business">Business</option></select></label><label className="block text-sm font-semibold">{draft.id?'Replacement API key (optional)':'API key'}<Input name="providerKey" aria-label="Provider API key" type="password" autoComplete="new-password" required={!draft.id}/></label><p className="text-xs text-muted-foreground">Encrypted · Dev-only · Saved keys are never displayed. Configured does not mean verified. API usage is billed by the provider, separately from chat subscriptions.</p><Button type="submit" disabled={busy}><Save/>{busy?'Saving…':'Save account'}</Button></form>}</DialogContent></Dialog>
    <AlertDialog open={!!toDelete} onOpenChange={o=>{if(!o)setToDelete(null);}}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete {toDelete?.label}?</AlertDialogTitle><AlertDialogDescription>The saved key is removed permanently. Agents whose published setup uses this account must switch first. The change is recorded in the history.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction disabled={busy} onClick={e=>{e.preventDefault();void confirmDelete();}}>Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </section>;
}
