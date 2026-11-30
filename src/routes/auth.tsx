import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCopy, useBrandImage } from "@/lib/app-config";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Sign in — HuddleUp Manager Workspace" },
      { name: "description", content: "Managers sign in to turn engagement signals into an action plan." },
      { property: "og:title", content: "Sign in — HuddleUp Manager Workspace" },
      { property: "og:description", content: "Manager sign-in for the HuddleUp action block engine." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const nav = useNavigate();
  const { data: teams } = useQuery({ queryKey: ["signup-teams"], queryFn: async () => { const { data, error } = await supabase.rpc("signup_team_options"); if (error) throw error; return data ?? []; } });
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [team, setTeam] = useState("T01");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => data.user && nav({ to: "/", replace: true }));
  }, [nav]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        nav({ to: "/", replace: true });
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin, data: { full_name: name, team_id: team } },
        });
        if (error) throw error;
        if (data.session) nav({ to: "/", replace: true });
        else setSent(true);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  const copy = useCopy();
  const logo = useBrandImage("logo");
  const loginImg = useBrandImage("login");
  async function google() {
    const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
    if (r && "error" in r && r.error) toast.error(String(r.error));
  }

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <div className="hidden flex-col justify-between bg-sidebar p-10 text-sidebar-foreground md:flex">
        <div className="flex items-center gap-2.5">
          {logo ? <img src={logo.src} alt={logo.alt} className="size-9 rounded-lg object-contain" /> : <span className="grid size-9 place-items-center rounded-lg bg-sidebar-primary font-bold text-sidebar-primary-foreground">H</span>}
          <span className="text-lg font-bold text-sidebar-primary">{copy("app.name")}</span>
        </div>
        <div>
          <h1 className="text-4xl font-extrabold leading-tight text-sidebar-primary">{copy("auth.title")}</h1>
          <p className="mt-3 max-w-md text-sidebar-foreground/80">{copy("auth.welcome")}</p>
          {loginImg && <img src={loginImg.src} alt={loginImg.alt} className="mt-6 max-h-64 rounded-2xl object-cover" />}
        </div>
        <p className="text-xs text-sidebar-foreground/60">Synthetic demo data. Not Gallup data.</p>
      </div>
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          {sent ? (
            <div className="text-center">
              <h2 className="text-2xl font-bold">Check your email</h2>
              <p className="mt-2 text-sm text-muted-foreground">We sent a confirmation link to {email}. Open it to start using your workspace.</p>
              <Button variant="link" onClick={() => { setSent(false); setMode("in"); }}>Back to sign in</Button>
            </div>
          ) : (
            <>
              <h2 className="text-2xl font-bold">{mode === "in" ? "Sign in" : "Create manager account"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">Manager access only.</p>
              <Button variant="outline" className="mt-6 w-full" onClick={google}>Continue with Google</Button>
              <div className="my-4 text-center text-xs text-muted-foreground">or with email</div>
              <form onSubmit={submit} className="space-y-3">
                {mode === "up" && (
                  <>
                    <div><Label htmlFor="name">Full name</Label><Input id="name" required value={name} onChange={(e) => setName(e.target.value)} /></div>
                    <div>
                      <Label>Team you manage</Label>
                      <Select value={team} onValueChange={setTeam}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{teams?.map((t) => <SelectItem key={t.team_id} value={t.team_id}>{t.name}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  </>
                )}
                <div><Label htmlFor="email">Email</Label><Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
                <div><Label htmlFor="pw">Password</Label><Input id="pw" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} /></div>
                <Button type="submit" className="w-full" disabled={busy}>{mode === "in" ? "Sign in" : "Create account"}</Button>
              </form>
              <button className="mt-4 w-full text-center text-sm text-primary hover:underline" onClick={() => setMode(mode === "in" ? "up" : "in")}>
                {mode === "in" ? "New manager? Create an account" : "Already have an account? Sign in"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
