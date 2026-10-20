import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Role = "Manager" | "HR Leader" | "Auditor";
type State = {
  teamId: string;
  role: Role;
  blockId: string | null;
  sessionId: string;
  setTeamId: (t: string) => void;
  setRole: (r: Role) => void;
  setBlockId: (b: string | null) => void;
};
const Ctx = createContext<State | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [teamId, setTeamId] = useState("T01");
  const [role, setRole] = useState<Role>("Manager");
  const [blockId, setBlockId] = useState<string | null>("REC_02");
  const [sessionId, setSessionId] = useState("ssr");

  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem("huddleup") ?? "{}");
      if (s.teamId && /^T\d\d$/.test(s.teamId)) setTeamId(s.teamId);
      if (s.role) setRole(s.role);
      if (s.blockId !== undefined) setBlockId(s.blockId);
      setSessionId(s.sessionId ?? crypto.randomUUID());
    } catch {
      setSessionId(crypto.randomUUID());
    }
  }, []);
  useEffect(() => {
    if (sessionId === "ssr") return;
    localStorage.setItem("huddleup", JSON.stringify({ teamId, role, blockId, sessionId }));
  }, [teamId, role, blockId, sessionId]);

  return <Ctx.Provider value={{ teamId, role, blockId, sessionId, setTeamId, setRole, setBlockId }}>{children}</Ctx.Provider>;
}

export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside provider");
  return c;
}
