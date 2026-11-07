import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bell, CheckCheck } from "lucide-react";
import { toast } from "sonner";
import { useApp } from "@/lib/app-state";
import { getNotifications, markNotificationsRead } from "@/lib/notifications.functions";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
export function NotificationBell() {
  const {userId,canAccess}=useApp();
  const qc=useQueryClient();
  const [open,setOpen]=useState(false);
  const key=["notifications",userId];
  const notices=useQuery({queryKey:key,queryFn:()=>getNotifications(),refetchInterval:30000});
  useEffect(()=>{const ch=supabase.channel(`notifications-${userId}-${crypto.randomUUID()}`).on("postgres_changes",{event:"*",schema:"public",table:"notifications",filter:`user_id=eq.${userId}`},()=>{void qc.invalidateQueries({queryKey:["notifications",userId]});}).subscribe();return()=>{void supabase.removeChannel(ch);};},[userId,qc]);
  const read=useMutation({mutationFn:(ids:string[])=>markNotificationsRead({data:{ids}}),onSuccess:()=>{void qc.invalidateQueries({queryKey:key});},onError:()=>toast.error("Could not mark notifications read")});
  const unread=(notices.data??[]).filter(n=>!n.read_at);
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button variant="ghost" size="icon" className="relative shrink-0" aria-label={`Notifications${unread.length?` · ${unread.length} unread`:""}`} help="Relevant changes to your team, plans, block reviews and trials."><Bell />{unread.length>0&&<span className="absolute right-0 top-0 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{unread.length>99?"99+":unread.length}</span>}</Button></PopoverTrigger>
    <PopoverContent align="end" className="w-[min(400px,calc(100vw-2rem))] p-0">
      <div className="flex items-center justify-between border-b p-4"><h2 className="font-display font-bold">Notifications</h2><Button size="icon" variant="ghost" aria-label="Mark all read" help="Mark the displayed notifications as read." disabled={!unread.length||read.isPending} onClick={()=>read.mutate(unread.map(n=>n.id))}><CheckCheck /></Button></div>
      <div className="max-h-[65dvh] overflow-y-auto">
        {notices.isPending?<p className="p-4 text-sm text-muted-foreground">Loading notifications…</p>:notices.isError?<p role="alert" className="p-4 text-sm text-destructive">Notifications could not load.</p>:!notices.data?.length?<p className="p-5 text-sm text-muted-foreground">You're all caught up.</p>:notices.data.map(n=>{
          const to=n.module==="library"?canAccess("module:library")?"/library":"/builder":n.module==="insights"?"/insights":n.module==="builder"?"/builder":n.module==="myplan"?"/my-plan":n.module==="followup"?"/followup":null;
          const content=<><div className="flex items-start gap-2"><span className="min-w-0 flex-1 font-semibold">{n.title}</span>{!n.read_at&&<span className="mt-1 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" />}</div><p className="mt-1 text-sm text-muted-foreground">{n.body}</p><p className="mt-2 text-xs text-muted-foreground">{new Date(n.created_at).toLocaleString()}</p></>;
          return <article key={n.id} className="border-b last:border-b-0">{to&&canAccess(`module:${n.module==="library"&&!canAccess("module:library")?"builder":n.module}`)?<Link to={to} className="block p-4 transition hover:bg-muted" onClick={()=>{read.mutate([n.id]);setOpen(false);}}>{content}</Link>:<div className="p-4">{content}{!n.read_at&&<Button variant="ghost" size="sm" onClick={()=>read.mutate([n.id])}>Mark read</Button>}</div>}</article>;
        })}
      </div>
    </PopoverContent>
  </Popover>;
}