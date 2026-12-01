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
- Coach identity is shared; greetings never consume coaching turns.
- Chat chart units and presentation requests use tested pure rules in chat-chart.rules.ts; ResultChart uses independent labeled axes for two dimensions and separate plots for more, reusing prior data for layout requests.
- Contextual help uses the shared Hint/HelpLabel and design-system tooltips; Button exposes explicit help and icon-label fallbacks so actions keep their original behavior.
- Recommendation logic (eligibility, scoring, sequencing, validators) lives in `src/lib/engine.ts` as pure functions with tests; AI never scores or invents blocks.
- Use TanStack server functions with dynamically imported server helpers, not Edge Functions, to preserve client/server boundaries.
- Read nested AGENTS.md files before changing their directories (src/lib/AGENTS.md holds block-library, review and financial rules).
- Browser reads only views/tables with anon SELECT policies; `survey_responses` and `employees` have no client grants and are reached only through the `team_q12_scores` view (suppresses n<5).
- The data agent runs SQL only through `public.run_readonly_query` (allowlist, read-only, 3s timeout, 200 rows), plus a code scope guard that rejects other teams' literals and rows.
- Four agents in agents.server.ts use tested agents.rules.ts validators. All support published version pins and built-in rollback/fallback through agent-production.server.ts; routing, SQL/privacy and retrieval stay in code. The built-in router retains optional direct Anthropic plus nonterminal gateway fallback and never answers content. Traces separate router provenance from downstream models.
- Agent suites persist actual step start/results via checks.server.ts; System Checks polls confirmed progress, labels interrupted runs, and separates Dev-only sanitized browser reports from backend passes. Known cleanup reproduction stays in a local error boundary; the regression uses the production scroll helper.
- Auth roles live in public.user_roles; developer-only administration uses authenticated role validation before importing admin clients, and transactional settings changes protect self/last-developer access. Module/agent overrides live in public.user_access; verify them at server entry points and before agent dispatch, never trust UI visibility.
- User administration and live journeys use separate authenticated server-function modules, append-only durable audit snapshots and developer-only realtime tables; telemetry stores navigation/agent metadata, not chat content. Usage comes from provider token responses, and catalog-priced costs are labeled estimates (unknown costs stay null).
- Browser chat session identifiers are namespaced by authenticated user at server entry points to prevent cross-account history reuse.
- Manager-edited plan sequences are checked by `checkManagerSequence` in engine.ts on both client (live) and server (on save).
- Plan lifecycle rules live in `src/lib/lifecycle.rules.ts` and are enforced at authenticated mutation entry points plus database triggers; a separate draft flag distinguishes saved drafts from new recommendations without changing legacy status constraints.
- Notifications use durable user-scoped rows, domain-change triggers, authenticated reads and scoped realtime; never expose other teams' data or link users to unavailable modules.
- Team members use the `employee` role linked via profiles.employee_id; they reach only /my-plan through authenticated `team.functions.ts`. Plan start (24h after acceptance or first member view) follows `shouldStartPlan` plus the `start_due_plans` DB function; member views/completions live in plan_member_activity and managers see participation only, never individual survey answers.
- Financial views are never granted to anon; agent views are service_role only. Re-check grants after every new view because Supabase default privileges grant ALL.
- Financial administration uses /financial and the independent HR/Dev module:financial server guard; manager Follow-up remains separate from admin access.
- App customization (texts, theme tokens, branding images) is a validated payload in `customization.rules.ts`; drafts are per developer, publishing/rollback goes through `publish_app_config` into append-only `app_config_versions`, and everyone reads only the `app_config_published` view; images live in a private bucket served by `/api/public/branding/$assetId`.
- User Preview (`/preview` + `/preview-app`) renders only in-code synthetic fixtures (`preview-fixtures.ts`), never calls the backend or impersonates users; its writes are disabled.
- Block Network (/network) is developer-only via the module:journey guard; its plan sequences come from a requireDeveloper server function returning only dates, status and block order, and layouts/stages are pure tested functions in block-network.rules.ts.
- Block connection learning uses completion/outcome-triggered durable jobs, a leased single-flight runner and append-only suggestion/edge history; suggestions never mutate the Action Graph, ranking or financial rules. Active endpoints and referenced aggregate evidence are validated in code and rechecked at commit.
- Plan oversight uses authenticated plan-screens.functions.ts with a dedicated HR/Dev module guard; explicit aggregate DTOs suppress under-five outcomes and never return individual pulse answers, while simulated history remains read-only.
- New plan-screen reads use ordered readAllRows pagination before aggregation to avoid the Data API row cap; escalation responses use shared plain-word DTOs rather than exposing encoded action details.
- Manager–member plan conversations and reminders live in append-only `plan_member_messages` (service-role only, reached through `followup-actions.functions.ts`); plan close conditions are pure `closeReadiness` checks so the UI and server agree.
- Chat agents use paginated full session history for intent/language only, never verified facts; Coach stays block-scoped. Pure chat-presentation/chart rules humanize results without changing raw data or privacy validators.
- Home is the only manager analytics page; /insights redirects and MERGED_INTO_HOME hides it, for one clear view.
- Coach memory: manager-shared notes/transcripts/audio live in service-role-only `coach_memory` (user+team scoped, soft-forgotten via forgotten_at) reached through coach-memory.functions.ts; forget intent and context trimming are tested pure rules in coach-memory.rules.ts. Audio transcription uses the Lovable AI Gateway (not an agent turn).
