import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getMyAccess } from "./admin.functions";
import { hasAccess, type AccessMap } from "./access.rules";

/** Only the Manager role exists for now. It is a real role stored on the server (user_roles). */
export type Role = "Manager" | "Developer" | "HR" | "Employee";
type State = {
  teamId: string;
  role: Role;
  userId: string;
  fullName: string;
  email: string;
  blockId: string | null;
  sessionId: string;
  setBlockId: (b: string | null) => void;
  newSession: () => void;
  canAccess: (resource: string) => boolean;
  accessMap: AccessMap;
  accessEnabled: boolean;
};
const Ctx = createContext<State | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [blockId, setBlockId] = useState<string | null>("REC_02");
  const [sessionId, setSessionId] = useState("ssr");
  const me = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) throw new Error("Not signed in");
      const permissions = await getMyAccess();
      const [{ data: p }, { data: r }] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", u.user.id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", u.user.id),
      ]);
      return { user: u.user, profile: p, permissions, isManager: (r ?? []).some((x) => x.role === "manager"), isDev: (r ?? []).some((x) => x.role === "developer"), isHr: (r ?? []).some((x) => x.role === "hr"), isEmployee: (r ?? []).some((x) => x.role === "employee") };
    },
  });
  useEffect(() => {
    const uid = me.data?.user.id;
    if (!uid) return;
    // Keep the same conversation across reloads for the same user; new user => new session.
    try {
      const s = JSON.parse(localStorage.getItem("huddleup") ?? "{}");
      if (s.userId === uid && s.sessionId) { setSessionId(s.sessionId); return; }
      const id = crypto.randomUUID();
      localStorage.setItem("huddleup", JSON.stringify({ ...s, userId: uid, sessionId: id }));
      setSessionId(id);
    } catch { setSessionId(crypto.randomUUID()); }
  }, [me.data?.user.id]);

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem("huddleup") ?? "{}");
      if (s.blockId !== undefined) setBlockId(s.blockId);
      setSessionId(s.sessionId ?? crypto.randomUUID());
    } catch {
      setSessionId(crypto.randomUUID());
    }
  }, []);
  useEffect(() => {
    if (sessionId === "ssr") return;
    const prev = JSON.parse(localStorage.getItem("huddleup") ?? "{}"); localStorage.setItem("huddleup", JSON.stringify({ ...prev, blockId, sessionId }));
  }, [blockId, sessionId]);

  if (me.isLoading) return <div className="grid min-h-screen place-items-center text-sm text-muted-foreground">Loading your workspace…</div>;
  if (!(me.data?.isManager || me.data?.isDev || me.data?.isHr || me.data?.isEmployee) || !me.data.profile?.team_id)
    return (
      <div className="grid min-h-screen place-items-center px-4 text-center">
        <div>
          <p className="font-semibold">This account has no role in HuddleUp.</p>
          <button className="mt-3 text-sm text-primary underline" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </div>
    );

  const { user, profile } = me.data;
  return (
    <Ctx.Provider
      value={{
        teamId: profile.team_id ?? "",
        role: (me.data.isDev ? "Developer" : me.data.isHr ? "HR" : me.data.isManager ? "Manager" : "Employee") as Role,
        userId: user.id,
        fullName: profile.full_name ?? user.email ?? "Manager",
        email: user.email ?? "",
        blockId,
        sessionId,
        setBlockId,
        newSession: () => setSessionId(crypto.randomUUID()),
        canAccess: resource => hasAccess(me.data.permissions.role, resource, me.data.permissions.access as AccessMap, me.data.permissions.enabled),
        accessMap: me.data.permissions.access as AccessMap,
        accessEnabled: me.data.permissions.enabled,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}
