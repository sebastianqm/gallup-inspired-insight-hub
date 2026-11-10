# Roadmap

## Selected-manager portraits in User journeys
- [x] Use the selected manager's department for active Coach and Data agent portraits; retain icons when idle or Everyone is selected.
- [x] Browser-rendered map verified with Lucía/Diego then Ethan/Sofía, Data detail opening, idle and Everyone icons; build OK. Full Dev session was unavailable; visual checks used isolated fixtures.

## Coach data analyst interaction repair
- [x] Reproduced missing analyst identity and missing Coach continuation in the requesting manager's authenticated open chat.
- [x] Repaired Coach dispatch without pending blocks, shared invitation/follow-up rules, explicit analyst identity and visible no-data responses.
- [x] 46 regression tests passed; same real manager question now shows Coach invitation → Diego's verified scores → Lucía's contextual coaching; build OK.

## Human, plan-guided Coach
- [x] Plan context, agenda greeting, new instructions, session notes, human small talk/repair, new reply checks, uncounted small talk, tests and live Spanish run.

## Ask HuddleUp analysts
- [x] Eight fictional analyst portraits, names per area, header/empty state/reply faces and "Ask <name> about your team…".
- [x] Analyst greeting (real database fact only, no repeats, welcome-back, analyst_greeting trace) and first-person data/evidence voice.
- [x] Fast greeting model, 7-second limit and typing indicator; live analyst greeting came from the model in about 4 seconds.
- [ ] Live Coach greeting on the fast model — not exercised in the browser this turn.

## Named Coach greetings
- [x] Names, server-trusted persona and portrait labels; coaching safeguards, model selection, stages and limits preserved.
- [x] Separate authenticated assistant greetings, durable deduplication/last-five history, language/local context, four-second model deadline, 12+ fallback templates per language and 8h welcome-back rule.
- [x] Real signed-in manager: initial greeting, navigation preserves saved messages, clear produces a different greeting, first manager answer remains Turn 1 of 12; targeted tests and build pass.
- [ ] Live 8h welcome-back and model-generated greeting acceptance — elapsed-time behavior covered by pure tests; current live greetings used fallback after model deadline.

## Department Coach portraits
- [x] Eight fictional 512px JPG portraits compressed (30–46KB), existing departments verified, shared helper with 10 passing department/default tests.
- [x] Coach card, header, assistant replies, navigation, CTAs and journey map/popups use portraits and AI labels; real Dev card/map/popup verified, build OK, portrait sheet supplied.
- [x] Real requesting manager session verified department portrait, named header and Coach reply; no roles or permissions changed.

## Natural manager chat
- [x] Full paginated context and natural multilingual team prompts, preserving models, production pins and privacy validators.
- [x] Human-readable table labels/statuses, line/bar charts and independent scales; 57 targeted tests and real Manager active-plans → team overview → recognition history → English follow-up passed.

## Prompt 3B corrections (no application data changes)
- [x] Supplied migration 0051 applied verbatim and read back; tested rejection versus deletion and read-only history.
- [x] Simulated-history check uses engine starter/reachability rules; closure scope excludes pre-Follow-up history without changing it.
- [x] HR escalation plain-word DTOs show item, outcome, reason/date and waiting state; simulated inbox controls hidden.
- [x] Employee history filtered server-side; ordered pagination covers HR, employee, manager progress/history and Builder plans.
- [x] 260 tests and 23/23 live engine checks passed; Manager T01 Completed=2, Deleted=1 verified in browser.
- [ ] Verify supplied 77-plan simulation batch and simulated HR inbox in real UI — batch is absent (0 simulated plans, 6 activity rows); no data loaded or changed. HR/employee live writes intentionally not exercised under no-data-change constraint.

## Action plan history (prompts 1-3)
- [x] Prompt 1: migration 0048_action_plan_history.sql applied verbatim (simulation markers, 5 history tables, block_learning_stats view, guarded functions)
- [x] Prompt 2: engine v1.0 rules (starter vs continuation eligibility, 1-3/5-exception size, evidence tie-break, learned score from block_learning_stats, history sentence), plan_recommendations writes, followup_sent event_code fix, plan closes only on Follow-up answers, team pulse (plan_pulse_answers, 7-day window, outcomes row), is_simulated stability filters (planNumber, signalQ, financial). Verified: 231 tests, typecheck/build OK, engine suite 18/18 in System Checks
- [x] Prompt 3 screens/actions: manager decisions, 5-block exception, trial links, history/outcomes, units, RES_03 escalation, employee read-only history/pulse, HR/Dev Team plans with actions/connections/inbox, three named System Checks; no historical rows changed. 247 tests passed, build OK; Manager history desktop/mobile verified, HR access denied for Manager.
- [ ] Prompt 3 data acceptance: 10 existing completed plans have no plan_followups and 0 or 2 outcomes (must not change data); no simulated plans installed so actual simulation acceptance unverified. HR/Dev and employee live action acceptance requires an authorized role session; no writes performed against plans for verification.

## Block connection learning
- [x] Queue every plan completion and reportable historical outcome update durably without duplicate completion calls; both app completion actions invoke the processor.
- [x] Analyze active blocks, previous connections and privacy-safe historical/current outcomes; save validated suggestions with dates, reasons and immutable provenance.
- [x] Show learning status and connection history to Dev in Block Network; preserve existing reviewer, edges, plans and financial/ranking rules.
- [x] Real Manager created/accepted/completed Q01 Plan #7; one actual review generated two suggestions, read back in real Dev Network. 98 tests and 20/20 live engine checks passed.
- [ ] Automatic wake-up/drain for concurrent completions and late outcome imports — blocked by unavailable managed event-delivery configuration; pending jobs require the Dev processing control. No recurring polling configured and no activation of suggested edges.

## Provider account management
- [x] Dev-only encrypted personal/business accounts with write-only replacement and disable controls; server-only vault, no browser grants
- [x] Account selection/resolution in isolated agent settings, activation and tests; existing production agents unchanged
- [x] Real Dev creation/reload/edit/business label/disable verified; key field blank on reopen, metadata-only responses, no page errors, 157 tests and build OK
- [ ] Live own-provider acceptance — requires a real supplied API key; synthetic acceptance account is disabled and never sent to a provider

## Time-based financial costs
- [x] Migration 0036 adds/backfills 20 drivers and three assumptions; deprecated manual field retained. Pure time-cost and aggregate tests preserve impact/ranking math.
- [x] Per-plan driver snapshots and stored breakdowns, all 12 teams recalculated, read-only F6 reproduces T12 cost 171.6346153846 and net 1374.1987179487.
- [x] Standalone HR/Dev Financial impact formula/driver editor and assumptions; library Performance driver text; manager time table with explicit rate-free DTO.
- [x] 152/152 tests, build OK; F1–F6 passed in real Dev browser (engine 12/13: existing Q07 gap). Driver save/reload and real Manager panel/dialog/mobile verified without page errors. SQL, team before/after and T12 JSON delivered in validation report.
- [ ] HR browser acceptance — available demo login did not reach financial editor; fresh authorized HR session unavailable. Existing HR/Dev permission tests remain passing.

## AI Agents Management
- [x] Approved plan; additive registry, immutable configuration/prompt versions, owner-scoped conversation/events, sourced memory, export jobs and audit; explicit browser grants/RLS and transactional completion/import
- [x] Eight-tab Dev console, create/edit/clone/status controls, prompt drafts/publication/diff/restore/files, provider configuration, real isolated tests, history/search, sourced unverified memory/index/invalidation/redaction and manual retention application
- [x] Bounded ZIP export/import with manifest/checksums/path and decompression limits, explicit conflict strategy and Testing-only restoration; private 5-minute download links; all-agent export generates individual packages
- [x] Real Dev verified create/publish, GPT→Claude→GPT in one conversation, refresh-visible history, memory follow-up, atomic completion, ZIP download/import, activation/pause rejection/archive and index rebuild. Manager UI redirects and direct server denial; owner RLS returns no rows. Mobile width 390 has no overflow; 137 tests passed, build OK. Engine 11/12 (existing Q07 gap), F1–F5 all passed with unchanged ranking hash.
- [x] Configurable production prompts/providers connected for all four built-ins with published version pins, permanent backup and scoped manager validation; isolated console testing remains separate from live dispatch
- [ ] Automatic retention scheduler, multi-account credential administration, organization-membership rollout, paginated large-history/background exports and a single all-agent ZIP — not implemented in this bounded increment
- [ ] Direct own-provider API acceptance — blocked by absent OpenAI/Anthropic/Google credentials (managed gateway switching verified)
- [ ] Verify Cloud backup inventory and isolated database restore — blocked by unavailable inventory/restore evidence; status explicitly unverified

## System Checks diagnostic flow
- [x] Show new sanitized Coach/browser reports separately from agent checks; isolated reproduction of the previous cleanup error, current production helper regression verified. Historical worker logs are not imported.
- [x] Persist real check-step starts/results and show descriptions/details with the active step highlighted; interrupted runs never count as passes
- [x] Signed-in Dev: expected cleanup error reproduced without page crash, diagnostic report captured/read back, engine showed actual Q07 coverage failure, real Coach suite 6/6 passed with illuminated live step and final details. 18 regression tests passed and build OK.

## Automatic performance selection
- [x] Automatically select by observed performance, protect the top 15 measured performers against all HR/Dev modifications and allow tail overrides until performance changes
- [x] Notify HR/Dev about selection-boundary performance; 29 tests passed, signed-in Dev saved/reloaded 20/20 selection, UI edit lock and server suspension rejection verified, build OK. Only four blocks currently have reportable performance, so only four are protected until more measured outcomes exist.

## Notifications and block maturity
- [x] Add top-right persistent notification bell for relevant team insights/data, plans and library changes, read state and scoped live updates
- [x] Separate origin labels from maturity; add time-limited trials and awaiting-decision state; expiry excludes new recommendations even before library reconciliation
- [x] Reconcile initial 21 active to 20, provide performance-ranked selection and approved trials sharing capacity; HR/Dev manages global activation
- [x] Signed-in manager notification/read state and authorized Dev selection/trial saved and reloaded; capacity rejection verified, 34 regression tests passed and build OK

## Manager proposal pop-up
- [x] Show actual AI review state, safeguards and final approval/pending/rejection in a reopenable dialog
- [x] Verified real signed-in manager submission: reviewing → pending HR/Dev with similar-block results; close/reopen works, no browser errors, 15 regression tests passed and build OK

## Learned block review
- [x] Persist explicit HR/Dev approval/rejection feedback atomically and reuse only equivalent, unambiguous decisions
- [x] Show rejection and learned outcomes, preserve capacity and permanent audit
- [x] 60 tests passed; signed-in manager proposal reviewed against real catalog, pending result visible without browser errors; build OK
- [ ] Verify HR/Dev decision followed by automatic equivalent-proposal resolution — current managed session is Manager; no authorized HR/Dev test session available

## Contextual hover help
- [x] Add accessible help to navigation, icon controls, plan actions/statuses, library metrics and agent usage
- [x] Verify navigation hover, contextual help via cursor/keyboard/touch in a signed-in manager session; no browser errors and build OK

## Active-block limits, proposal review and plan lifecycle
- [x] HR/Dev-only active-block limit (default 20), enforced atomically
- [x] Manager area selection, AI similarity review, automatic approval or pending review with historical performance and labeled team scenarios
- [x] Group builder plans by status; enforce edit/delete rules and prevent duplicate in-progress recommendations
- [x] 52 tests; signed-in manager similarity review and draft/save/delete/read-only flows verified against stored results
- [x] Dev capacity/selection screen verified with authorized managed session; save selection, start 14-day trial and reload persisted state

- [x] Add developer-only user administration, roles, module/agent permissions, access history and audited create/edit/delete
- [x] Add live visual user journeys with per-agent tokens and accurately labeled consumption
- [x] Verify permissions, user-management lifecycle and live journey end-to-end
- [x] Implement optional own-key Agent 1 routing, provider/model provenance, and System Checks check
- [ ] Verify direct Anthropic routing — awaiting ANTHROPIC_API_KEY (ANTHROPIC_MODEL optional); no direct-provider live request made
- [x] Run router regression tests (21 passed) and verify three saved gateway/rule chat traces through signed-in UI
- [x] Fix coach effect cleanup; reproduced failure with non-void scrollIntoView, then verified real coach reply with no browser errors and 21 passing tests; error reporting unchanged
- [ ] Confirm coach fix on affected browsers — waiting for user to publish the correction and colleagues to retry
- [x] Verified coach works end-to-end on published app for all 5 demo accounts (Emily/Michael/Sarah/David/dev)
- [x] Ruled out: server-side 500s in last hour, corrupt/expired/chunked auth tokens, blocked backend (repro: redirects to /auth, no crash)
- [x] Approve the 15 draft activities (content filled, Action Graph linked); engine check "Every Q12 area has an approved, linked activity" passes and Emily built and accepted a Q02 plan
- [ ] Review the approved activity wording — written by the AI as demo content, not by HR; evidence sources still only SRC_001 (recognition), so new areas show "no evidence yet"

## Block library management (Dev + HR)
- [x] Migration: hr role, blocks origin/audit columns, block_history table
- [x] Access rules: hr role, module:library, server guards
- [x] Server functions: list + performance stats, create/edit, approve/suspend/activate, delete, CSV bulk import, manager proposal — all with history
- [x] New /library module UI (blocks, performance by manager/team/role, history, CSV import)
- [x] Manager "propose block" in action plan builder (draft, pending HR/Dev approval)
- [x] Admin user management supports hr role
- [x] Tests + end-to-end verification (manager denied + proposal; HR full lifecycle incl. CSV, delete guard; 45 vitest)

## Financial impact (Gallup coefficients)
- [x] Separate Financial impact into /financial for Dev/HR with independent server permissions and user-management controls; manager Follow-up and financial math unchanged. Real Dev browser verified totals/team inputs, library tab removal and HR/manager permission controls; no browser errors, 42 tests passed, build OK.
- [x] Team financial inputs, Gallup coefficient assumptions with change history, deterministic per-team impact runs with traces and validators, block attribution, privacy-safe manager view and HR/Dev admin
- [x] Manager Follow-up panel (impact, cost, net, ROI, illustrative pill, attribution, "How is this calculated?"), Library Financial impact tab, one-pager EST. IMPACT tile
- [x] Data agent answers financial questions from the scoped `agent_team_financial_impact` view (service_role only); orchestrator routes `financial_question`; approved sources SRC_002–SRC_004
- [x] Security: financial views/tables never granted to anon; revokes made permanent (migrations 0029/0030) after Supabase default privileges leaked ALL to anon/authenticated
- [x] System Checks engine suite F1–F5: known-case math, run reproduces from stored inputs, ranking untouched (md5 + trace validator), privilege/column exposure audit, suppressed teams hidden — all pass live; 117/117 vitest, build OK
- [ ] Re-run the full engine suite and the HR/Dev and employee UI sessions with a developer login — minting another user's session needs your approval, so only the manager session and server-level checks ran this turn

## Agent production rollout
- [x] Dev Live & Tokens view shows effective Default/deployed pinned versions and reported production tokens with period/refresh controls. Real Dev totals match database aggregates for all four agents; 35 regression tests passed, Default/unavailable rules tested, no browser errors and build OK.
- [x] Coach now shares fixed-contract/semantic-rejection fallback and metering; deployment checks agent/version-kind ownership. All four published v1 deployments left active after real Dev deployment and Manager routing/data/evidence/Coach replies with passing validators; 179 tests and build OK, no browser errors.
- [x] Coach: deploy published console version to managers, built-in backup button, automatic fallback with history
- [x] Extend publish/deploy/restore to Orchestrator, Data and Evidence with fixed routing, SQL/privacy and evidence contracts. Real Dev published/deployed/restored all three; real Manager traces confirm deployed routing/data/evidence, and rejected evidence recovered through built-in backup. All four restored to original built-in state after acceptance; 172 tests passed, no browser errors.

## Developer Console
- [x] App Customization: content, theme, branding, drafts, publish, rollback
- [x] User Preview: Manager/Employee/Admin, viewport sizes, role comparison, read-only

## Prompt 2b — history counts like real data + trial links + fixes
- [x] Migration 0049 applied (counts_as_followup, block_trial_links, block_connection_stats, updated functions)
- [x] Part B: undo is_simulated filters (planNumber, signalQ, financial, team plans); window_days=84 -> counts_as_followup
- [x] Part C: blocks mix like nodes (reachable chain, trial links in loadCatalog, max 1 trial per plan, agent context)
- [x] Part D: starter rule fix, plan_recommendations only recommended blocks, closeDuePulses fixes, units_planned map, historySentence fix
- [x] New engine tests; 240 tests pass, typecheck+build OK, System Checks engine suite 20/20
- [x] Prompt 3 screens/actions implemented; acceptance limitations recorded above
- [x] Follow-up: send/close pulse now, close checklist (blocks recorded + pulse closed; pending members warn), reminders, permanent manager–member chat
- [x] Organization module for Dev; manager/Dev click a team to see its roster

## Prompt 4: role menus, guided plan creation, navigation editor
- [ ] Part A: default grouped menus per role (Manager/Employee/HR/Developer), landing = first item, "More" group for override-accessible modules, HR gets module:home (Organization overview)
- [ ] Part B: 5-step guided plan creation in Action Plan Builder (Focus area, Recommendation, Adjust, Schedule, Review and accept) with Back/Continue, step in URL, save draft from step 3, accept leads to Coach
- [ ] Part C: Navigation tab in App Customization (Dev only): per-role groups/modules reorder, move, hide, live preview, reset to default, stored in customization config with validation and version diff
- [ ] Tests: navigation rules, wizard rules, access changes; run full suite + build; screenshots of plan flow step 2 and step 4 for T01
- [x] Part A done: grouped default menus per role in Shell via navigation.rules (Manager cycle order, Employee my-plan, HR lands on Organization overview with module:home, Dev five groups); "More" group for override modules; Block Network is its own dev-only module id
- [x] Part B done: 5-step guided flow in builder.tsx (Focus area, Recommendation, Adjust, Schedule, Review and accept), step in URL, Back keeps edits, save draft from step 3, accept leads to Coach (?plan=), read-only for accepted+ plans; verified live as T01 manager (Plan #15 Q05 created, steps 1-5 screenshotted)
- [x] Part C done: Navigation tab in App Customization with per-role group/module reorder, move, hide, drag and drop, live sidebar preview, reset to default; stored in config navigation section with structural + publish validation and "Navigation: <Role>" version diffs
- [x] 291 tests passed, typecheck clean, build OK. Not verified live: Navigation editor drag-drop in browser (Dev session needed), unsaved-changes dialog

## Ask HuddleUp analyst persona
- [ ] 8 analyst portraits (src/assets/analyst) + analyst identity helper
- [ ] Analyst face/name in header, empty state, replies (coach face for coach answers), placeholder
- [ ] Analyst greeting (reuse coach greeting rules, real DB fact only, analyst_greeting log)
- [ ] First-person human wording for data/evidence answers (no logic changes)
- [ ] Typing indicator with portrait + 7s greeting deadline (coach and analyst)
- [ ] Tests: name per department, reply face, greeting not a question, no invented numbers
