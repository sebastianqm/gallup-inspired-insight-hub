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
- Contextual help uses the shared Hint/HelpLabel and design-system tooltips; Button exposes explicit help and icon-label fallbacks so actions keep their original behavior.
- Recommendation logic (eligibility, scoring, sequencing, validators) lives in `src/lib/engine.ts` as pure functions with tests; AI never scores or invents blocks.
- The spec's "edge functions" are implemented as TanStack server functions in `src/lib/huddle.functions.ts`; DB/AI work lives in `src/lib/huddle.server.ts` (dynamically imported) because this stack forbids new Supabase Edge Functions.
- Browser reads only views/tables with anon SELECT policies; `survey_responses` and `employees` have no client grants and are reached only through the `team_q12_scores` view (suppresses n<5).
- The data agent runs SQL only through `public.run_readonly_query` (allowlist, read-only, 3s timeout, 200 rows), plus a code scope guard that rejects other teams' literals and rows.
- AI layer = 4 agents in `src/lib/agents.server.ts` (orchestrator, data, evidence+explainer, coach); pure rules/validators live in `src/lib/agents.rules.ts` with tests. Only the orchestrator uses an optional server-side Anthropic key with one gateway fallback for nonterminal errors; it never answers content. Traces retain its returned model and provider so downstream agents cannot overwrite routing provenance.
- Agent suites persist actual step start/results via checks.server.ts; System Checks polls confirmed progress, labels interrupted runs, and separates Dev-only sanitized browser reports from backend passes. Known cleanup reproduction stays in a local error boundary; the regression uses the production scroll helper.
- Auth roles live in public.user_roles; developer-only administration uses authenticated role validation before importing admin clients, and transactional settings changes protect self/last-developer access. Module/agent overrides live in public.user_access; verify them at server entry points and before agent dispatch, never trust UI visibility.
- User administration and live journeys use separate authenticated server-function modules, append-only durable audit snapshots and developer-only realtime tables; telemetry stores navigation/agent metadata, not chat content. Usage comes from provider token responses, and catalog-priced costs are labeled estimates (unknown costs stay null).
- Browser chat session identifiers are namespaced by authenticated user at server entry points to prevent cross-account history reuse.
- Manager-edited plan sequences are checked by `checkManagerSequence` in engine.ts on both client (live) and server (on save).
- Block library governance lives in `src/lib/blocks.functions.ts`/`blocks.server.ts`: HR/developer manage the library and capacity; manager proposals receive AI similarity review against active and historical blocks, with unique proposals auto-approved within capacity and other proposals pending. Database triggers serialize capacity changes; every mutation appends to permanent history and used blocks are suspended rather than deleted.
- Plan lifecycle rules live in `src/lib/lifecycle.rules.ts` and are enforced at authenticated mutation entry points plus database triggers; a separate draft flag distinguishes saved drafts from new recommendations without changing legacy status constraints.
- Proposal performance is computed in a restricted database function over privacy-safe comparable outcomes; team scenarios are deterministic, explicitly noncausal illustrations and require reportable observations.
- Block maturity is separate from origin and review; database reconciliation selects by privacy-safe observed performance, protects the best 15 measured approved blocks from all manual mutations and preserves tail overrides until the performance snapshot changes. Unknown performance is never a protected leader; trials share capacity and expire. AI may explain but never invent performance or rank it.
- Notifications use durable user-scoped rows, domain-change triggers, authenticated reads and scoped realtime; never expose other teams' data or link users to unavailable modules.
- Manager proposal feedback uses a shared review dialog driven by the actual mutation state and returned decision; never simulate intermediate server progress or infer approval after a request error.
- Block-review learning uses versioned explicit HR/Dev feedback snapshots in permanent block history, never automatic outcomes; AI classifies equivalence and pure block-learning rules enforce same-area, conflict, inactive and capacity safeguards. Edited/deleted feedback sources are not reusable.
- Team members use the `employee` role linked via profiles.employee_id; they reach only /my-plan through authenticated `team.functions.ts`. Plan start (24h after acceptance or first member view) follows `shouldStartPlan` plus the `start_due_plans` DB function; member views/completions live in plan_member_activity and managers see participation only, never individual survey answers.
- Block costs live in public.block_costs (per-team cycle cost, HR/Dev-managed), never on public.blocks, so protect_top_performers cannot block cost edits on protected blocks; the deprecated blocks.cost_per_team column stays unused.
- Financial impact runs are deterministic: pure rules/mappers in `src/lib/financial.rules.ts` (with tests), DB orchestration in `src/lib/financial.server.ts`, HR/Dev-only trigger via `recalculateFinancialImpact` in `src/lib/financial.functions.ts`. Every run writes a trace plus validators (including an md5 proof that ranked_block_portfolio() is unchanged) into financial_impact_runs; results must never feed ranking, selection, maturity or trials, and missing team_financials aborts the run (never a default salary).
- Financial views are never granted to anon; agent views are service_role only. Re-check grants after every new view because Supabase default privileges grant ALL.
- Financial administration uses /financial and the independent HR/Dev module:financial server guard; manager Follow-up remains separate from admin access.
