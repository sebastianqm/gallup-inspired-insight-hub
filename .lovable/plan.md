# AI Agents Management for HuddleUp

## Result
A developer-only console for configuring, testing and monitoring agents, with portable prompts, history and memory owned by HuddleUp—not by a model provider. Keep the existing Gallup Joy appearance and all current manager, employee, financial and block-library workflows.

## Existing infrastructure and constraints
- Reuse the existing `developer` role (the application's equivalent of `dev`), authentication, server authorization, usage tracking, traces and audit patterns.
- Preserve the four existing chat agents and separate block reviewer. Configurable prompts/providers must not override deterministic scoring, SQL restrictions, evidence validation, coach limits or privacy thresholds.
- Existing team membership provides an established data boundary; a company label is not an organization authorization boundary. New records must carry explicit owner/team scope, with organization scope only where a verified membership model exists. No global employee-data browser or export.
- Only the managed Lovable AI credential is currently configured; there are no provider connections or own Anthropic/OpenAI/Google keys. Provider choices lacking credentials must show “Not configured” and cannot execute. Never substitute a provider silently when verifying a switch.
- Lovable Cloud documents daily database backups, but backup inventory and restore verification are not available through the application's current tools. Display this distinction honestly; exports are not backups and storage files are not covered by database backups.

## Incremental implementation

### 1. Durable foundations and access
- Add **Developer Console → AI Agents Management**, with Overview, Agents, Prompt Studio, Model Settings, Memory, History, Exports & Backups and Audit Logs.
- Add an independent module permission and verify the enabled developer role and module access for every privileged server operation.
- Create additive storage for agent registrations, configuration versions, prompt versions, conversations/messages, executions/tool events, memory/source links, export jobs and administrative audit. Reuse existing traces and usage through links rather than duplicating legacy telemetry.
- Enforce explicit grants, RLS, version uniqueness, idempotency keys and append-oriented historical events. Archive retains history; published prompts/configurations remain immutable snapshots.
- Register existing agent definitions from their real configuration; never fabricate execution statistics or historical prompt versions. Existing history remains intact and visibly distinguished from newly versioned runs.

### 2. Agent and prompt controls
- Search/filter the registry by status, environment and provider; show real executions, errors, tokens and known estimated costs, with unavailable values clearly distinguished from zero.
- Implement create, clone, edit, activate, pause and archive with confirmations and audit entries.
- Provide configuration forms for responsibilities, allowlisted tools/sources, environment, model, supported parameters, timeout/retries/fallback and enforceable usage limits.
- Implement prompt drafts, notes, immutable publication, history, visual comparisons, restoration as a new version, upload/download and isolated draft tests.

### 3. Provider-independent execution and history
- Introduce typed provider adapters and capability validation. Credentials are selected by secure identifiers; no key-entry field that stores credentials in application records.
- Support configured OpenAI, Anthropic and Google endpoints through server-only adapters; additional compatible providers extend the same interface.
- Persist input/output, exact configuration/prompt versions, actual provider/model, observable tool events, evidence references, status, errors, usage and trace links before returning results. Do not store private model reasoning.
- Draft testing uses developer-owned test conversations and validated tools; it cannot deploy prompts or change manager recommendations.
- Integrate existing agents incrementally, retaining their original hard safeguards and scopes. Switching providers preserves the conversation ID and all prior events.

### 4. History and memory governance
- Build chronological history and execution detail views, filtered by agent, provider/model, authorized user/team, date and status; connect evidence, tools and related memory.
- Separate raw history from session context, summaries, recommendations, decisions and outcomes. Each memory item carries scope, source, version and confidence/validation metadata.
- Implement search, source inspection, invalidation, audited redaction and retention controls. Model-generated memory remains unverified unless validated by an explicit application decision.
- Use indexed database retrieval first; do not introduce embeddings or a vector service unless retrieval requirements justify it. Index rebuilding must perform actual supported work, not a decorative action.

### 5. Portable export/import and backup visibility
- Implement individual/all-agent configuration, prompts, history, execution/tool logs, memory and full ZIP exports, including incremental cursors, record counts, schema version and file checksums.
- Generate bounded exports server-side; larger exports use durable jobs and private storage with expiring download links. Enforce configured size/record limits rather than silently truncating.
- Validate archive paths, decompressed sizes, manifests, checksums, schemas, ownership, references and prohibited secrets. Show an import preview and explicit conflict strategy before committing.
- Default import to a new agent in Testing; restoring an existing agent requires explicit confirmation and appends versions/events rather than silently overwriting production history.
- Show actual export job status separately from Cloud backup information. Mark latest snapshot and restore test as unverified unless evidence is supplied. Do not add a pretend backup scheduler or destructive production restore control.

### 6. Acceptance and documentation
- Add and run focused tests for developer-only authorization, scope isolation, immutable versions, idempotent persistence, provider/config compatibility, usage limits, redaction and export/import integrity.
- Verify real developer create → publish → test → refresh → history → ZIP export → test import flows, plus non-developer denial.
- Verify GPT → Claude → GPT in the same conversation only when those providers are configured; otherwise report the missing credential dependencies and keep those acceptance items open.
- Re-run the existing engine/privacy/financial tests, including F1–F5, and check for browser errors. Existing missing Q07 activity is reported separately, not fixed by changing engagement rules.
- Document provider extension rules in `AGENTS.md` and keep the implementation checklist in `roadmap.md`.

## Technical details
- New protected page: `src/routes/_authenticated/agents.tsx`, with app-specific head metadata and shared Shell/design-system components.
- Client-safe schemas/rules in focused agent-management modules with adjacent tests; authenticated RPC wrappers in `*.functions.ts`; privileged persistence and adapters in dynamically imported `*.server.ts` modules.
- Apply additive PostgreSQL migrations through the existing migration tool, with grants followed by RLS and policies. Transactional database functions handle publication, imports and audit consistency.
- Use Worker-compatible AI/ZIP libraries and Web Crypto checksums. Credentials remain server-side; large downloads use private storage and time-limited access.
- No destructive migrations, new authentication system, provider-owned conversation storage or changes to deterministic Q12 logic.

## Dependencies requiring truthful status
Own-provider execution needs configured provider credentials. Independent organization-level isolation needs a verified organization membership model before any broader scope is enabled. Cloud backup inventory and isolated database-restore verification require evidence or infrastructure not currently exposed to this app; neither will be claimed complete without verification.