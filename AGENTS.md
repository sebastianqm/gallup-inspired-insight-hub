<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Recommendation logic (eligibility, scoring, sequencing, validators) lives in `src/lib/engine.ts` as pure functions with tests; AI never scores or invents blocks.
- The spec's "edge functions" are implemented as TanStack server functions in `src/lib/huddle.functions.ts`; DB/AI work lives in `src/lib/huddle.server.ts` (dynamically imported) because this stack forbids new Supabase Edge Functions.
- Browser reads only views/tables with anon SELECT policies; `survey_responses` and `employees` have no client grants and are reached only through the `team_q12_scores` view (suppresses n<5).
- The data agent runs SQL only through `public.run_readonly_query` (allowlist, read-only, 3s timeout, 200 rows), plus a code scope guard that rejects other teams' literals and rows.
- AI layer = 4 agents in `src/lib/agents.server.ts` (orchestrator, data, evidence+explainer, coach); pure rules/validators live in `src/lib/agents.rules.ts` with tests. The orchestrator routes via Claude on the Lovable gateway, never answers content; trace_id is minted in code and every agent appends to the same trace row.
- Agent live test suites live in `src/lib/agent-checks.server.ts`, run from the System Checks page.
- Auth is real: roles live in public.user_roles — `manager` (assigned by the signup trigger, team in public.profiles) and `developer` (granted manually; UI limited to System Checks and Trace detail). Write server functions use requireSupabaseAuth and verify has_role + team ownership server-side.
- Manager-edited plan sequences are checked by `checkManagerSequence` in engine.ts on both client (live) and server (on save).
