import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Team structure for the Organization chart: managers only their own team, developers any team.
 * Returns roster facts only (role, tenure, work mode) — never survey answers or scores.
 */
export const getTeamStructure = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ teamId: z.string() }))
  .handler(async ({ context, data }) => {
    await (await import("./access.server")).requireAccess(context, "module:org");
    const [{ data: isDev }, { data: prof }] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "developer" }),
      context.supabase.from("profiles").select("team_id").eq("id", context.userId).maybeSingle(),
    ]);
    if (!isDev && prof?.team_id !== data.teamId) throw new Error("You can only see your own team's structure.");
    const { db } = await import("./huddle.server");
    const [{ data: team }, { data: emps }, { data: accts }] = await Promise.all([
      db.from("teams").select("team_id,name,manager_name,manager_id,department,location,function").eq("team_id", data.teamId).single(),
      db.from("employees").select("employee_id,role,role_level,tenure_band,work_mode,employment_type,is_manager,manager_id").eq("team_id", data.teamId).is("termination_date", null).order("employee_id"),
      db.from("profiles").select("employee_id,full_name").eq("team_id", data.teamId).not("employee_id", "is", null),
    ]);
    if (!team) throw new Error("Team not found.");
    const name = (id: string) => accts?.find(a => a.employee_id === id)?.full_name ?? null;
    const members = (emps ?? []).filter(e => !e.is_manager).map(e => ({
      employeeId: e.employee_id, name: name(e.employee_id), role: e.role ?? "Team member", level: e.role_level,
      tenure: e.tenure_band, workMode: e.work_mode, employment: e.employment_type, hasAccount: !!name(e.employee_id),
    }));
    return { team, members };
  });
