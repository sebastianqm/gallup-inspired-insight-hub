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
- The data agent runs SQL only through `public.run_readonly_query` (allowlist, read-only, 3s timeout, 200 rows).
- Auth is real: only the `manager` role exists (public.user_roles, assigned by the signup trigger) and each manager's team lives in public.profiles; write server functions use requireSupabaseAuth and verify has_role + team ownership server-side.
- Manager-edited plan sequences are checked by `checkManagerSequence` in engine.ts on both client (live) and server (on save).
