import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, Plus, RotateCcw, Save, Send, Trash2, Upload } from "lucide-react";
import { DndContext, PointerSensor, closestCenter, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { PageTitle, Panel, Pill, Empty } from "@/components/hu/kit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { getCustomization, saveCustomizationDraft, discardCustomizationDraft, publishCustomization, restoreCustomization, uploadBrandImage } from "@/lib/customization.functions";
import { CONTENT_REGISTRY, THEME_TOKENS, EMPTY_CONFIG, HEX, contrastIssues, contrastRatio, themeValue, diffConfig, publishIssues, MAX_IMAGE_BYTES, IMAGE_TYPES, CONTRAST_PAIRS, type ConfigPayload, type MediaSlot } from "@/lib/customization.rules";
import { DEFAULT_MENUS, ROLE_LABELS, defaultModules, type RoleNav } from "@/lib/navigation.rules";
import { MODULES, type ManagedRole } from "@/lib/access.rules";
import { setPreviewConfig, useAppConfig } from "@/lib/app-config";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/customize")({
  head: () => ({ meta: [
    { title: "App Customization — HuddleUp Developer Console" },
    { name: "description", content: "Edit HuddleUp texts, colors and images with drafts, preview, publishing and rollback." },
    { property: "og:title", content: "App Customization — HuddleUp" },
    { property: "og:description", content: "Developer console for HuddleUp branding and content." },
  ] }),
  component: Customize,
});

const SLOTS: { slot: MediaSlot; label: string; where: string }[] = [
  { slot: "logo", label: "Application logo", where: "Sidebar and sign-in page" },
  { slot: "login", label: "Sign-in / welcome image", where: "Left panel of the sign-in page" },
];

function Customize() {
  const qc = useQueryClient();
  const ws = useQuery({ queryKey: ["customization"], queryFn: () => getCustomization() });
  const { previewing } = useAppConfig();
  const [draft, setDraft] = useState<ConfigPayload>(EMPTY_CONFIG);
  const [dirty, setDirty] = useState(false);
  const [confirm, setConfirm] = useState<null | "publish" | { restore: number }>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState("All");

  useEffect(() => {
    if (!ws.data || dirty) return;
    setDraft(ws.data.draft?.payload ?? ws.data.published?.payload ?? EMPTY_CONFIG);
  }, [ws.data, dirty]);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const live = ws.data?.published?.payload ?? EMPTY_CONFIG;
  const changes = useMemo(() => diffConfig(live, draft), [live, draft]);
  const issues = useMemo(() => publishIssues(draft), [draft]);
  const update = (fn: (d: ConfigPayload) => ConfigPayload) => { setDraft(d => fn(structuredClone(d))); setDirty(true); };
  const refresh = () => qc.invalidateQueries({ queryKey: ["customization"] });

  const save = useMutation({ mutationFn: () => saveCustomizationDraft({ data: draft }), onSuccess: () => { setDirty(false); refresh(); toast.success("Draft saved. Only you can see it."); }, onError: e => toast.error(e.message) });
  const discard = useMutation({ mutationFn: () => discardCustomizationDraft(), onSuccess: () => { setDirty(false); setPreviewConfig(null); setDraft(live); refresh(); toast.success("Draft discarded."); }, onError: e => toast.error(e.message) });
  const publish = useMutation({
    mutationFn: async () => { await saveCustomizationDraft({ data: draft }); return publishCustomization(); },
    onSuccess: r => { setDirty(false); setPreviewConfig(null); refresh(); qc.invalidateQueries({ queryKey: ["app-config"] }); toast.success(`Version ${r.version} is live for everyone.`); },
    onError: e => toast.error(`Not published: ${e.message}`),
  });
  const restore = useMutation({
    mutationFn: (version: number) => restoreCustomization({ data: { version } }),
    onSuccess: r => { setPreviewConfig(null); refresh(); qc.invalidateQueries({ queryKey: ["app-config"] }); toast.success(`Restored as new version ${r.version}.`); },
    onError: e => toast.error(e.message),
  });
  const upload = useMutation({
    mutationFn: async ({ slot, file }: { slot: MediaSlot; file: File }) => {
      if (file.size > MAX_IMAGE_BYTES) throw new Error("Images must be 2 MB or smaller.");
      if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) throw new Error("Only PNG, JPG or WEBP images are accepted.");
      const buf = new Uint8Array(await file.arrayBuffer());
      let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      const alt = draft.media[slot]?.alt || (slot === "logo" ? "Company logo" : "Welcome image");
      const r = await uploadBrandImage({ data: { slot, mime: file.type as (typeof IMAGE_TYPES)[number], base64: btoa(bin), alt } });
      return { slot, assetId: r.assetId, alt };
    },
    onSuccess: ({ slot, assetId, alt }) => { update(d => ({ ...d, media: { ...d.media, [slot]: { assetId, alt } } })); refresh(); toast.success("Image uploaded to your draft. Save or publish to keep it."); },
    onError: e => toast.error(e.message),
  });

  const pages = ["All", ...new Set(CONTENT_REGISTRY.map(e => e.page))];
  const rows = CONTENT_REGISTRY.filter(e => (page === "All" || e.page === page) && `${e.key} ${e.label} ${e.page}`.toLowerCase().includes(search.toLowerCase()));

  if (ws.isLoading) return <p className="text-sm text-muted-foreground">Loading customization…</p>;
  if (ws.error) return <Empty>{ws.error.message}</Empty>;

  return (
    <div className="space-y-6">
      <PageTitle title="App Customization" sub="Change texts, colors and images. Drafts are private until you publish." right={
        <div className="flex flex-wrap gap-2">
          <Pill tone={ws.data?.published ? "ok" : "soft"}>Live: {ws.data?.published ? `v${ws.data.published.version}` : "default"}</Pill>
          {dirty && <Pill tone="warn">Unsaved changes</Pill>}
          {!dirty && ws.data?.draft && <Pill tone="navy">Draft saved</Pill>}
        </div>} />

      <Panel className="flex flex-wrap items-center gap-2">
        <Button help="Save your changes privately. Nobody else sees them." onClick={() => save.mutate()} disabled={save.isPending || !!issues.find(i => !i.includes("contrast"))}><Save /> Save draft</Button>
        <Button help="Throw away the saved draft and go back to the live version." variant="outline" onClick={() => discard.mutate()} disabled={discard.isPending || (!dirty && !ws.data?.draft)}><Trash2 /> Discard changes</Button>
        <Button help="Show this draft across the app in your browser only." variant="outline" onClick={() => { setPreviewConfig(previewing ? null : draft); }}>{previewing ? <><EyeOff /> Stop preview</> : <><Eye /> Preview</>}</Button>
        <Button help="Check the draft and make it live for every user." className="ml-auto" onClick={() => setConfirm("publish")} disabled={!changes.length || publish.isPending}><Send /> Publish changes</Button>
        {issues.length > 0 && <ul className="w-full list-disc pl-5 text-xs text-destructive">{issues.map(i => <li key={i}>{i}</li>)}</ul>}
      </Panel>

      <Tabs defaultValue="content">
        <TabsList className="flex-wrap">
          <TabsTrigger value="content">Content</TabsTrigger>
          <TabsTrigger value="theme">Colors & Theme</TabsTrigger>
          <TabsTrigger value="media">Images & Branding</TabsTrigger>
          <TabsTrigger value="navigation">Navigation</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
          <TabsTrigger value="history">Version History</TabsTrigger>
        </TabsList>

        <TabsContent value="content" className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input placeholder="Search texts…" value={search} onChange={e => setSearch(e.target.value)} className="max-w-xs" aria-label="Search texts" />
            <select className="rounded-md border bg-card px-3 text-sm" value={page} onChange={e => setPage(e.target.value)} aria-label="Filter by page">{pages.map(p => <option key={p}>{p}</option>)}</select>
          </div>
          <Panel className="divide-y p-0">
            {rows.map(e => {
              const v = draft.content[e.key] ?? "";
              return (
                <div key={e.key} className="grid gap-2 p-4 md:grid-cols-[220px_1fr]">
                  <div><div className="text-sm font-semibold">{e.label}</div><div className="font-mono text-[11px] text-muted-foreground">{e.page} · {e.key}</div></div>
                  <div>
                    <Input value={v} placeholder={e.fallback || "(empty)"} maxLength={e.max} aria-label={e.label}
                      onChange={ev => update(d => { if (ev.target.value) d.content[e.key] = ev.target.value; else delete d.content[e.key]; return d; })} />
                    <div className="mt-1 text-[11px] text-muted-foreground">{v ? `${v.length}/${e.max}` : "Using the default text"}</div>
                  </div>
                </div>
              );
            })}
            {!rows.length && <div className="p-6 text-center text-sm text-muted-foreground">No texts match.</div>}
          </Panel>
        </TabsContent>

        <TabsContent value="theme" className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <Panel className="grid gap-3 sm:grid-cols-2">
            {THEME_TOKENS.map(t => {
              const v = draft.theme[t.key] ?? "";
              return (
                <label key={t.key} className="flex items-center gap-3 rounded-xl border p-3">
                  <input type="color" value={themeValue(draft.theme, t.key)} onChange={e => update(d => { d.theme[t.key] = e.target.value; return d; })} className="size-10 cursor-pointer rounded border-0 bg-transparent" aria-label={`${t.label} color`} />
                  <span className="flex-1"><span className="block text-sm font-semibold">{t.label}</span>
                    <Input value={v} placeholder={`default ${t.fallback}`} className={`mt-1 h-8 font-mono text-xs ${v && !HEX.test(v) ? "border-destructive" : ""}`} onChange={e => update(d => { if (e.target.value) d.theme[t.key] = e.target.value; else delete d.theme[t.key]; return d; })} aria-label={`${t.label} HEX`} />
                  </span>
                  {v && <Button variant="ghost" size="icon" help="Use the default color" aria-label={`Reset ${t.label}`} onClick={() => update(d => { delete d.theme[t.key]; return d; })}><RotateCcw /></Button>}
                </label>
              );
            })}
            <p className="text-xs text-muted-foreground sm:col-span-2">Score colors (below / near / above target) keep their meaning and cannot be changed here.</p>
          </Panel>
          <div className="space-y-3">
            <ThemeSample theme={draft.theme} />
            <Panel>
              <div className="mb-2 text-sm font-semibold">Readability check</div>
              {CONTRAST_PAIRS.map(([fg, bg, label]) => { const r = contrastRatio(themeValue(draft.theme, fg), themeValue(draft.theme, bg)); return (
                <div key={label} className="flex justify-between text-xs"><span>{label}</span><span className={r < 4.5 ? "font-bold text-destructive" : "text-success"}>{r.toFixed(2)}:1 {r < 4.5 ? "too low" : "OK"}</span></div>); })}
              {contrastIssues(draft.theme).length > 0 && <p className="mt-2 text-xs text-destructive">Fix these before publishing (minimum 4.5:1).</p>}
            </Panel>
          </div>
        </TabsContent>

        <TabsContent value="media" className="grid gap-4 md:grid-cols-2">
          {SLOTS.map(s => {
            const cur = draft.media[s.slot];
            const history = (ws.data?.media ?? []).filter((m: any) => m.slot === s.slot);
            return (
              <Panel key={s.slot} className="space-y-3">
                <div><div className="font-semibold">{s.label}</div><div className="text-xs text-muted-foreground">{s.where} · PNG, JPG or WEBP up to 2 MB</div></div>
                <div className="grid h-40 place-items-center rounded-xl border bg-muted">
                  {cur ? <img src={`/api/public/branding/${cur.assetId}`} alt={cur.alt} className="max-h-36 max-w-full object-contain" /> : <span className="text-xs text-muted-foreground">Using the built-in default</span>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm font-semibold hover:bg-muted">
                    <Upload className="size-4" /> {upload.isPending ? "Uploading…" : cur ? "Replace" : "Upload"}
                    <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) upload.mutate({ slot: s.slot, file: f }); e.target.value = ""; }} />
                  </label>
                  {cur && <Button variant="outline" onClick={() => update(d => { delete d.media[s.slot]; return d; })}><RotateCcw /> Use default</Button>}
                </div>
                {cur && <label className="block text-xs font-semibold">Alt text (for screen readers)
                  <Input className="mt-1" maxLength={150} value={cur.alt} onChange={e => update(d => { d.media[s.slot] = { ...cur, alt: e.target.value }; return d; })} /></label>}
                {history.length > 0 && <div>
                  <div className="mb-1 text-xs font-semibold text-muted-foreground">Previous images (kept, click to restore)</div>
                  <div className="flex flex-wrap gap-2">{history.slice(0, 8).map((m: any) => (
                    <button key={m.id} onClick={() => update(d => { d.media[s.slot] = { assetId: m.id, alt: m.alt || cur?.alt || s.label }; return d; })} className={`size-14 overflow-hidden rounded-lg border ${cur?.assetId === m.id ? "ring-2 ring-primary" : ""}`} aria-label={`Restore image from ${new Date(m.created_at).toLocaleString()}`}>
                      <img src={`/api/public/branding/${m.id}`} alt="" className="size-full object-contain" />
                    </button>))}</div>
                </div>}
              </Panel>
            );
          })}
        </TabsContent>

        <TabsContent value="navigation">
          <NavEditor draft={draft} update={update} />
        </TabsContent>

        <TabsContent value="preview" className="space-y-3">
          <Panel className="space-y-2">
            <p className="text-sm">Turn on preview to see your draft on every page of the app, in your browser only. Managers and employees keep seeing the live version.</p>
            <Button onClick={() => setPreviewConfig(previewing ? null : draft)}>{previewing ? "Stop preview" : "Preview this draft across the app"}</Button>
            <p className="text-xs text-muted-foreground">For phone and tablet sizes, use User Preview.</p>
          </Panel>
          <Panel><div className="mb-2 text-sm font-semibold">Changes compared with the live version ({changes.length})</div>
            {changes.length ? <ul className="list-disc pl-5 text-sm">{changes.map(c => <li key={c}>{c}</li>)}</ul> : <p className="text-sm text-muted-foreground">No changes yet.</p>}</Panel>
        </TabsContent>

        <TabsContent value="history" className="space-y-3">
          {ws.data?.published && <Button variant="outline" onClick={() => setConfirm({ restore: 0 })}><RotateCcw /> Reset to built-in defaults</Button>}
          <Panel className="divide-y p-0">
            {(ws.data?.versions ?? []).map((v: any, i: number) => (
              <div key={v.id} className="flex flex-wrap items-center gap-3 p-4">
                <div className="font-display text-lg font-bold">v{v.version}</div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">{new Date(v.created_at).toLocaleString()} · {v.author}</div>
                  <div className="truncate text-xs text-muted-foreground">{(v.summary as string[]).join(" · ") || "—"}</div>
                  <div className="font-mono text-[10px] text-muted-foreground">{v.id}</div>
                </div>
                <Pill tone={i === 0 ? "ok" : "soft"}>{i === 0 ? "Live" : v.status === "rollback" ? `Rollback of v${v.restored_from}` : "Published"}</Pill>
                {i !== 0 && <Button variant="outline" size="sm" onClick={() => setConfirm({ restore: v.version })}><RotateCcw /> Restore version</Button>}
              </div>
            ))}
            {!ws.data?.versions.length && <div className="p-6 text-center text-sm text-muted-foreground">Nothing published yet. The app uses its built-in defaults.</div>}
          </Panel>
        </TabsContent>
      </Tabs>

      <AlertDialog open={!!confirm} onOpenChange={o => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "publish" ? "Publish these changes to everyone?" : typeof confirm === "object" && confirm?.restore === 0 ? "Reset to the built-in defaults?" : `Restore version ${typeof confirm === "object" && confirm ? confirm.restore : ""}?`}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="text-sm">
                {confirm === "publish" ? <>
                  <p>All users will see these {changes.length} change(s). The current live version stays in history.</p>
                  <ul className="mt-2 max-h-40 list-disc overflow-auto pl-5">{changes.map(c => <li key={c}>{c}</li>)}</ul>
                </> : <p>This publishes a new version copied from the old one. History is not erased.</p>}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={confirm === "publish" && issues.length > 0} onClick={() => { if (confirm === "publish") publish.mutate(); else if (confirm) restore.mutate(confirm.restore); setConfirm(null); }}>{confirm === "publish" ? "Publish" : "Restore"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Navigation editor: orders and groups what each role can already open. It never grants access. */
function NavEditor({ draft, update }: { draft: ConfigPayload; update: (fn: (d: ConfigPayload) => ConfigPayload) => void }) {
  const [role, setRole] = useState<ManagedRole>("manager");
  const rn: RoleNav = draft.navigation[role] ?? DEFAULT_MENUS[role];
  const available = defaultModules(role);
  const listed = new Set([...rn.groups.flatMap((g) => g.modules), ...rn.hidden]);
  const unlisted = available.filter((id) => !listed.has(id));
  const label = (id: string) => MODULES.find((m) => m.id === id)?.label ?? id;

  const edit = (fn: (r: RoleNav) => void) =>
    update((d) => {
      const cur: RoleNav = structuredClone(d.navigation[role] ?? DEFAULT_MENUS[role]);
      fn(cur);
      d.navigation = { ...d.navigation, [role]: cur };
      return d;
    });

  const moveGroup = (i: number, dir: -1 | 1) => edit((r) => { const j = i + dir; if (j < 0 || j >= r.groups.length) return; [r.groups[i], r.groups[j]] = [r.groups[j]!, r.groups[i]!]; });
  const moveModule = (gi: number, mi: number, dir: -1 | 1) => edit((r) => { const mods = r.groups[gi]!.modules; const j = mi + dir; if (j < 0 || j >= mods.length) return; [mods[mi], mods[j]] = [mods[j]!, mods[mi]!]; });
  const moveToGroup = (gi: number, mi: number, target: number) => edit((r) => { const mod = r.groups[gi]!.modules[mi]!; r.groups[gi]!.modules.splice(mi, 1); r.groups[target]!.modules.push(mod); });
  const hideModule = (gi: number, mi: number) => edit((r) => { const mod = r.groups[gi]!.modules[mi]!; r.groups[gi]!.modules.splice(mi, 1); r.hidden.push(mod); });
  const showModule = (id: string) => edit((r) => {
    r.hidden = r.hidden.filter((h) => h !== id);
    if (!r.groups[0]) r.groups.push({ id: `group-${Date.now().toString(36)}`, title: "More", modules: [] });
    r.groups[0]!.modules.push(id);
  });

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  function onDragEnd(e: DragEndEvent) {
    const a = String(e.active.id);
    const o = e.over ? String(e.over.id) : null;
    if (!o || !a.startsWith("mod:")) return;
    const [, fromG, modId] = a.split(":");
    edit((r) => {
      const fi = r.groups.findIndex((g) => g.id === fromG);
      if (fi === -1) return;
      const mi = r.groups[fi]!.modules.indexOf(modId!);
      if (mi === -1) return;
      if (o.startsWith("grp:")) {
        const ti = r.groups.findIndex((g) => g.id === o.slice(4));
        if (ti === -1 || ti === fi) return;
        r.groups[fi]!.modules.splice(mi, 1);
        r.groups[ti]!.modules.push(modId!);
      } else if (o.startsWith("mod:")) {
        const [, toG, overId] = o.split(":");
        const ti = r.groups.findIndex((g) => g.id === toG);
        if (ti === -1) return;
        r.groups[fi]!.modules.splice(mi, 1);
        const at = r.groups[ti]!.modules.indexOf(overId!);
        r.groups[ti]!.modules.splice(at === -1 ? r.groups[ti]!.modules.length : at, 0, modId!);
      }
    });
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
      <div className="space-y-4">
        <Panel className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">Menu for:</span>
          {(Object.keys(ROLE_LABELS) as ManagedRole[]).map((r) => (
            <Button key={r} size="sm" variant={role === r ? "default" : "outline"} onClick={() => setRole(r)}>{ROLE_LABELS[r]}</Button>
          ))}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => update((d) => { delete d.navigation[role]; return d; })} disabled={!draft.navigation[role]}>
            <RotateCcw /> Reset to default
          </Button>
        </Panel>
        <p className="text-xs text-muted-foreground">Only modules this role can already open are listed. Hiding a module removes it from the menu — the page still opens by its URL when access allows it. The first visible module is where {ROLE_LABELS[role]} lands after sign-in.</p>

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          {rn.groups.map((gr, gi) => (
            <NavGroupDrop key={gr.id} id={gr.id}>
              <div className="flex flex-wrap items-center gap-2">
                <Input value={gr.title} maxLength={30} aria-label="Group title" className="h-8 max-w-48 text-xs font-bold uppercase tracking-wider"
                  onChange={(e) => edit((r) => { r.groups[gi]!.title = e.target.value; })} />
                <Button size="icon" variant="ghost" className="size-7" onClick={() => moveGroup(gi, -1)} disabled={gi === 0} aria-label="Move group up"><ArrowUp /></Button>
                <Button size="icon" variant="ghost" className="size-7" onClick={() => moveGroup(gi, 1)} disabled={gi === rn.groups.length - 1} aria-label="Move group down"><ArrowDown /></Button>
                <Button size="icon" variant="ghost" className="size-7 text-destructive" onClick={() => edit((r) => { r.groups.splice(gi, 1); })} disabled={gr.modules.length > 0} aria-label="Delete empty group" help="Only empty groups can be deleted."><Trash2 /></Button>
              </div>
              <div className="mt-2 space-y-1.5">
                {gr.modules.map((m, mi) => (
                  <NavModuleRow key={m} groupId={gr.id} id={m} label={label(m)} mi={mi} total={gr.modules.length}
                    onUp={() => moveModule(gi, mi, -1)} onDown={() => moveModule(gi, mi, 1)} onHide={() => hideModule(gi, mi)}
                    targets={rn.groups.map((g, i) => ({ i, title: g.title })).filter((t) => t.i !== gi)}
                    onMoveTo={(t) => moveToGroup(gi, mi, t)} />
                ))}
                {!gr.modules.length && <p className="py-2 text-center text-xs text-muted-foreground">Empty group — drag modules here or delete it.</p>}
              </div>
            </NavGroupDrop>
          ))}
        </DndContext>

        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => edit((r) => { r.groups.push({ id: `group-${Date.now().toString(36)}`, title: "New group", modules: [] }); })}><Plus /> Add group</Button>
        </div>

        {(rn.hidden.length > 0 || unlisted.length > 0) && (
          <Panel>
            {rn.hidden.length > 0 && (
              <div className="mb-3">
                <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Hidden from the menu</div>
                <div className="flex flex-wrap gap-2">
                  {rn.hidden.map((m) => (
                    <span key={m} className="inline-flex items-center gap-2 rounded-full border bg-muted px-3 py-1 text-xs font-semibold">
                      {label(m)} <button className="text-primary underline" onClick={() => showModule(m)}>Show</button>
                    </span>
                  ))}
                </div>
              </div>
            )}
            {unlisted.length > 0 && <p className="text-xs text-muted-foreground">Not in this menu: {unlisted.map(label).join(", ")}. Users who can open them see them under “More”.</p>}
          </Panel>
        )}
      </div>

      {/* Live preview of the role's sidebar */}
      <Panel className="self-start">
        <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Live preview · {ROLE_LABELS[role]}</div>
        <div className="rounded-2xl bg-sidebar p-3 text-sidebar-foreground">
          {rn.groups.filter((g) => g.modules.length > 0).map((gr) => (
            <div key={gr.id} className="mb-3">
              <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-sidebar-foreground/50">{gr.title}</div>
              {gr.modules.map((m, i) => (
                <div key={m} className={cn("rounded-lg px-2 py-1.5 text-xs font-semibold", gi0(gr, rn) && i === 0 ? "bg-sidebar-primary text-sidebar-primary-foreground" : "text-sidebar-foreground/85")}>
                  {label(m)}{gi0(gr, rn) && i === 0 && <span className="ml-1 text-[9px] opacity-70">· lands here</span>}
                </div>
              ))}
            </div>
          ))}
          {rn.groups.every((g) => !g.modules.length) && <p className="p-2 text-xs text-sidebar-foreground/70">No visible modules — publishing is blocked.</p>}
        </div>
      </Panel>
    </div>
  );
}
const gi0 = (gr: { id: string }, rn: RoleNav) => rn.groups.find((g) => g.modules.length > 0)?.id === gr.id;

function NavGroupDrop({ id, children }: { id: string; children: React.ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `grp:${id}` });
  return <div ref={setNodeRef} className={cn("rounded-2xl border bg-card p-4 transition", isOver && "border-primary bg-secondary")}>{children}</div>;
}

function NavModuleRow({ groupId, id, label, mi, total, onUp, onDown, onHide, targets, onMoveTo }: {
  groupId: string; id: string; label: string; mi: number; total: number;
  onUp: () => void; onDown: () => void; onHide: () => void;
  targets: { i: number; title: string }[]; onMoveTo: (i: number) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `mod:${groupId}:${id}` });
  const { setNodeRef: setDrop, isOver } = useDroppable({ id: `mod:${groupId}:${id}` });
  return (
    <div ref={setDrop} className={cn("flex items-center gap-2 rounded-xl border bg-background p-2", isOver && "border-primary", isDragging && "opacity-40")}>
      <button ref={setNodeRef} {...attributes} {...listeners} className="cursor-grab touch-none text-muted-foreground hover:text-primary active:cursor-grabbing" aria-label={`Drag ${label}`}><GripVertical className="size-4" /></button>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{label}</span>
      <Button size="icon" variant="ghost" className="size-7" onClick={onUp} disabled={mi === 0} aria-label="Move up"><ArrowUp /></Button>
      <Button size="icon" variant="ghost" className="size-7" onClick={onDown} disabled={mi === total - 1} aria-label="Move down"><ArrowDown /></Button>
      {targets.length > 0 && (
        <select className="h-7 rounded-md border bg-card px-1 text-xs" value="" onChange={(e) => { if (e.target.value !== "") onMoveTo(Number(e.target.value)); }} aria-label="Move to group">
          <option value="">Move to…</option>
          {targets.map((t) => <option key={t.i} value={t.i}>{t.title}</option>)}
        </select>
      )}
      <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={onHide}>Hide</Button>
    </div>
  );
}

function ThemeSample({ theme }: { theme: Record<string, string> }) {
  const v = (k: string) => themeValue(theme, k);
  return (
    <div className="overflow-hidden rounded-2xl border" style={{ background: v("background"), color: v("foreground") }} aria-label="Theme preview">
      <div className="flex">
        <div className="w-20 p-3 text-[10px] font-semibold" style={{ background: v("sidebar"), color: v("sidebar_fg") }}>Menu<br />Home<br />Insights</div>
        <div className="flex-1 space-y-2 p-3">
          <div className="rounded-xl p-3 text-xs" style={{ background: v("card") }}>
            <div className="font-bold">Card title</div><div>Body text on a card</div>
            <div className="mt-2 flex gap-1">{[1, 2, 3, 4, 5].map(i => <span key={i} className="h-6 flex-1 rounded" style={{ background: v(`chart${i}`) }} />)}</div>
          </div>
          <div className="flex gap-2 text-xs">
            <span className="rounded-full px-3 py-1 font-semibold" style={{ background: v("primary"), color: v("primary_fg") }}>Primary</span>
            <span className="rounded-full px-3 py-1" style={{ background: v("secondary") }}>Secondary</span>
            <span className="rounded-full px-3 py-1" style={{ background: v("accent") }}>Accent</span>
          </div>
        </div>
      </div>
    </div>
  );
}
