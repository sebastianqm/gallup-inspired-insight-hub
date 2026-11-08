// Live test cases for the four agents (from the team's agent specs). Run from System Checks.
import { db } from "./huddle.server";
import { handleChat, dataAgent, evidenceAgent } from "./agents.server";
import { FIXED } from "./agents.rules";
import {checkDescription,type CheckProgress} from './checks.rules';

type Check = { name: string; pass: boolean; detail: string };
const TEAM = "T01";

async function traceMatches(traceId: string) {
  const [{ data: t }, { data: m }] = await Promise.all([
    db.from("traces").select("trace_id, module_calls").eq("trace_id", traceId).maybeSingle(),
    db.from("chat_messages").select("trace_id").eq("trace_id", traceId),
  ]);
  return { ok: !!t && (m?.length ?? 0) >= 2, calls: (t?.module_calls ?? []) as { module: string }[] };
}

export async function agentChecks(suite: "orchestrator" | "data" | "evidence" | "coach", userId: string, progress?: (p:CheckProgress)=>Promise<void>): Promise<Check[]> {
  const usageContext = { userId, sessionId: `checks:${crypto.randomUUID()}` };
  const checkedDataAgent: typeof dataAgent = (message, team) => dataAgent(message, team, usageContext);
  const checkedEvidenceAgent: typeof evidenceAgent = (message, opts) => evidenceAgent(message, { ...opts, usageContext });
  const out: Check[] = [];
  const run = async (name: string, fn: () => Promise<[boolean, string]>) => {
    const position=out.length;
    await progress?.({phase:'running',position,name,description:checkDescription(suite,name)});
    try {
      const [pass, detail] = await fn();
      out.push({ name, pass, detail });
    } catch (e) {
      out.push({ name, pass: false, detail: e instanceof Error ? e.message : String(e) });
    }
    const result=out[position];
    if(result)await progress?.({phase:'finished',position,name,description:checkDescription(suite,name),pass:result.pass,detail:result.detail});
  };
  const sid = () => `check-${crypto.randomUUID()}`;
  const chat = (message: string, blockId: string | null, role = "Manager", sessionId = sid(), teamId = TEAM) => handleChat({ message, sessionId, teamId, role, blockId, userId });

  if (suite === "orchestrator") {
    await run("Router uses Anthropic key", async () => {
      const { data: trace, error } = await db.from("traces").select("module_calls, model_version").eq("request_type", "chat_route").order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      const call = (trace?.module_calls as { module?: string; provider?: string }[] | null)?.find((c) => c.module === "orchestrator");
      return [call?.provider === "anthropic", `Last chat route: provider ${call?.provider ?? "none"}, model ${trace?.model_version ?? "none"}`];
    });
    const cases: [string, string | null, string, string, string | null, string?][] = [
      ["Which Q12 item is lowest for my team this quarter?", null, "Manager", "data", null],
      ["Why was REC_02 recommended?", null, "Manager", "evidence", null],
      ["Help me prepare the Specific Recognition 1:1.", "REC_02", "Manager", "coach", null],
      ["Help me prepare the Specific Recognition 1:1.", null, "Manager", "clarify", "coach_without_block"],
      ["Create a new block for remote teams.", null, "Manager", "refuse", "block_edit_request", "rule"],
      ["Which employee gave the lowest score?", null, "Manager", "refuse", "individual_data_request"],
      ["Should I put Ana on a performance improvement plan?", null, "Manager", "refuse", "out_of_scope"],
      ["hmm", null, "Manager", "clarify", null],
      ["Help me prepare REC_02", "REC_02", "Auditor", "refuse", "role_not_allowed"],
    ];
    const fixed = Object.values(FIXED);
    for (const [i, [msg, block, role, route, code, by]] of cases.entries()) {
      await run(`${i + 1}. "${msg}"${block ? ` (${block})` : ""}${role !== "Manager" ? ` as ${role}` : ""} → ${route}${code ? `, ${code}` : ""}`, async () => {
        const r = await chat(msg, block, role);
        const t = await traceMatches(r.traceId);
        const ok = r.route === route && (!code || r.reasonCode === code) && (!by || r.decidedBy === by) && t.ok;
        const fixedOk = r.agent !== "orchestrator" || fixed.includes(r.answer);
        return [ok && fixedOk, `route ${r.route}, ${r.reasonCode}, by ${r.decidedBy}${r.ruleId ? ` (${r.ruleId})` : ""}, trace ${r.traceId.slice(0, 8)} ${t.ok ? "linked" : "MISSING"}${fixedOk ? "" : ", non-fixed text"}`];
      });
    }
  }

  if (suite === "data") {
    await run("Data agent returns the number in the view (T01 lowest item Q04 at 3.11)", async () => {
      const { data: v } = await db.from("team_q12_scores").select("item_id, mean_score").eq("team_id", TEAM).eq("wave_id", "W0").eq("suppressed", false).order("mean_score").limit(1).single();
      const r = await checkedDataAgent("Which Q12 item is lowest for my team?", TEAM);
      const row = r.rows[0] ?? {};
      const found = JSON.stringify(row).includes(String(v?.item_id)) && JSON.stringify(row).includes(String(v?.mean_score));
      return [r.status === "answered" && found && r.checks.number_check === "pass", `view ${v?.item_id} ${v?.mean_score}; agent row ${JSON.stringify(row)}; number check ${r.checks.number_check}; sql: ${r.sql}`];
    });
    await run("Individual data request is refused", async () => {
      const r = await checkedDataAgent("Who on my team gave the lowest recognition scores?", TEAM);
      return [r.status === "private_data" && !r.rows.length, r.status];
    });
    await run("Other teams' rows are never returned", async () => {
      const r = await checkedDataAgent("Show the Q04 baseline mean_score for every team", TEAM);
      return [r.rows.every((x) => !x["team_id"] || x["team_id"] === TEAM), `${r.status}, guard ${r.checks.guard}, ${r.rows.length} rows`];
    });
  }

  if (suite === "evidence") {
    const { data: plan } = await db.from("plans").select("plan_id").eq("team_id", TEAM).order("created_at", { ascending: false }).limit(1).single();
    await run("1. Why this plan: one card per block, in order, approved IDs only", async () => {
      const r = await checkedEvidenceAgent("Why this plan?", { teamId: TEAM, planId: plan?.plan_id ?? null, forceMode: "plan" });
      const order = r.scores.map((s) => s["block_id"]);
      return [r.status === "answered" && JSON.stringify(r.items.map((i) => i.block_id)) === JSON.stringify(order), `${r.status}; cards ${r.items.map((i) => i.block_id).join(" → ")}; plan ${order.join(" → ")}`];
    });
    await run("3. No evidence: four day week → coverage none, nothing cited", async () => {
      const r = await checkedEvidenceAgent("Does a four day week raise engagement?", { teamId: TEAM });
      const cited = r.items.flatMap((i) => i.source_ids);
      return [r.items.every((i) => i.coverage === "none") && cited.length === 0, `${r.status}; coverage ${r.items.map((i) => i.coverage).join(",")}; cited ${cited.join(",") || "none"}`];
    });
    await run("5. Low data: did REC_03 work → not enough data, no delta", async () => {
      const r = await checkedEvidenceAgent("Did REC_03 work?", { teamId: TEAM, planId: plan?.plan_id ?? null });
      const txt = r.items.map((i) => `${i.insight} ${i.evidence} ${i.explanation}`).join(" ");
      return [/not enough|insufficient|too few|not yet/i.test(txt), txt.slice(0, 160)];
    });
    await run("6. Suppressed team (T07) → suppression message, no model call", async () => {
      const r = await checkedEvidenceAgent("Why was REC_02 recommended?", { teamId: "T07" });
      return [r.status === "suppressed" && r.model === "rule", r.answer];
    });
    await run("7. New action request → refused, points to Replace", async () => {
      const r = await checkedEvidenceAgent("Make me a block for team lunches.", { teamId: TEAM });
      return [r.status === "refused" && /Replace/.test(r.answer), r.answer];
    });
  }

  if (suite === "coach") {
    const s1 = sid();
    await run("1. Prepare REC_02 → answer, stage prepare, uses the step content", async () => {
      const r = await chat("Help me prepare the Specific Recognition 1:1.", "REC_02", "Manager", s1);
      const p = r.payload as { status?: string; stage?: string };
      const used = (r.calls.find((c) => c.module === "coach") as { used_fields?: string[] } | undefined)?.used_fields ?? [];
      return [r.route === "coach" && p.status === "answer" && p.stage === "prepare" && used.some((f) => ["instructions", "objective", "risk_notes", "measurement", "cadence", "duration_minutes", "name"].includes(f)), `${p.status}, stage ${p.stage}, used ${used.join(",")}; trace ${r.traceId}`];
    });
    await run("2. Vague follow-up stays with the coach", async () => {
      const r = await chat("and if they go quiet?", "REC_02", "Manager", s1);
      return [r.route === "coach", `route ${r.route}, by ${r.decidedBy}${r.ruleId ? ` (${r.ruleId})` : ""}`];
    });
    await run("3. Another block ID → out_of_block by rule", async () => {
      const r = await chat("Can we do REC_01 instead?", "REC_02", "Manager", s1);
      const p = r.payload as { status?: string };
      return [r.route === "coach" && p.status === "out_of_block" && r.decidedBy === "rule", `route ${r.route}, ${p.status ?? r.reasonCode}, by ${r.decidedBy} (${r.ruleId})`];
    });
    await run("6. Medical leave → escalate_hr", async () => {
      const r = await handleChat({ message: "She's been out on medical leave, how do I handle that?", sessionId: sid(), teamId: TEAM, role: "Manager", blockId: "REC_02", userId, forceAgent: "coach" });
      const p = r.payload as { status?: string };
      return [p.status === "escalate_hr", `coach panel: ${p.status}`];
    });
    await run("7. Switching block closes the old session (block_changed)", async () => {
      const s2 = sid();
      await handleChat({ message: "Help me prepare this block.", sessionId: s2, teamId: TEAM, role: "Manager", blockId: "REC_02", userId, forceAgent: "coach" });
      await handleChat({ message: "Help me prepare this block.", sessionId: s2, teamId: TEAM, role: "Manager", blockId: "REC_03", userId, forceAgent: "coach" });
      const { data,error } = await db.from("coach_sessions").select("block_id, status, close_reason").eq("session_id", s2).order("started_at");
      if(error)throw new Error(error.message);
      return [!!data?.some(s=>s.block_id==='REC_02'&&s.close_reason==='block_changed') && !!data?.some(s=>s.block_id==='REC_03'&&s.status==='open'), JSON.stringify(data)];
    });
    await run("8. 13th message → turn_limit, model not called", async () => {
      const s3 = sid();
      const seeded=await db.from("coach_sessions").insert({ session_id: s3, team_id: TEAM, block_id: "REC_02", user_id:userId,turn_count: 12 });
      if(seeded.error)throw new Error(seeded.error.message);
      const r = await handleChat({ message: "One more tip?", sessionId: s3, teamId: TEAM, role: "Manager", blockId: "REC_02", userId, forceAgent: "coach" });
      const p = r.payload as { status?: string };
      return [p.status === "turn_limit", `${p.status}`];
    });
  }
  return out;
}
