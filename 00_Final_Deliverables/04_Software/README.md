# HuddleUp: software README

Gallup Case Competition, Group 2. DNSC 6317 Business Analytics Practicum, The George Washington University School of Business, December 2026.

HuddleUp is a web app that turns a team's Gallup Q12 survey results into a short plan of research-backed manager actions, coaches the manager through it with AI agents, and checks with a follow-up pulse whether it worked. All data in the app is synthetic (the fictional retailer Harbor & Pine). It is not Gallup data.

## Table of contents

1. [How to open the app](#1-how-to-open-the-app)
2. [How HuddleUp connects to the GW OpenAI API](#2-how-huddleup-connects-to-the-gw-openai-api)
3. [Architecture](#3-architecture)
4. [Repository map](#4-repository-map)
5. [Data and privacy](#5-data-and-privacy)
6. [Testing and evaluation](#6-testing-and-evaluation)
7. [Run it locally](#7-run-it-locally)
8. [Limitations](#8-limitations)

## 1. How to open the app

- Live app and demo accounts: see [00_READ_ME_FIRST.txt](../00_READ_ME_FIRST.txt).
- Start as **Emily Carter** (store manager) to see the manager workflow, then as **Dev Reviewer** (developer) to see the oversight screens: Agent Map, Block Network, Financial impact, System Checks and traces.
- The app was built in Lovable (TanStack Start, React, TypeScript, Tailwind) on Lovable Cloud (Supabase PostgreSQL and authentication).

## 2. How HuddleUp connects to the GW OpenAI API

Every AI call in HuddleUp goes to the GW class Azure OpenAI resource.

| Setting | Value |
| --- | --- |
| Connection name in the app | GW Azure Class |
| Provider | Azure OpenAI (GW class sandbox) |
| Endpoint | `https://gw-sb-02.openai.azure.com/` |
| Deployment (model) | `gpt-5-mini` |
| API version | `2024-12-01-preview` |
| Last connection test | Passed, November 17, 2026 |

How it works in the code:

- The connection is stored in the table `ai_provider_accounts`. The API key is encrypted and never sent to the browser (migrations `0037_ai_provider_account_vault.sql` and `0053_azure_provider_accounts.sql`).
- A developer manages it in the app under AI Agents Management, Provider accounts ([`src/components/hu/agent-management/ProviderAccounts.tsx`](../../src/components/hu/agent-management/ProviderAccounts.tsx)).
- Each agent's production model and prompt version are pinned in `ai_agent_production` and called through [`src/lib/agent-production.server.ts`](../../src/lib/agent-production.server.ts), with rollback and fallback.
- Since November 8, 2026, all production calls use `azure:gpt-5-mini-2025-08-07`. Earlier test calls (October 24 to November 8) used the Lovable AI gateway.
- Every call is logged with its trace ID, model, tokens, time and status in `agent_usage` and `traces`, and appears in the Agent Map and the Audit screen.

## 3. Architecture

Four AI agents, each with one job. The AI explains; deterministic code (tools) computes every number.

| Agent | Job | Technique |
| --- | --- | --- |
| Orchestrator | Reads each request and sends it to one agent. It never answers by itself. | Intent routing |
| Data agent (analyst persona, for example Diego) | Turns a question into a read-only SQL query; the database does the math. | Text-to-SQL through `public.run_readonly_query` (allowlist, read-only, 3 s timeout, 200 rows) |
| Evidence + Explainer | Explains why an action is recommended, from approved research only. | RAG (retrieval-augmented generation) over the block library and its sources |
| Coach (persona, for example Lucía) | Helps the manager prepare and run the current action. | Block-scoped conversation with turn limits |

A fifth background job, the Block agent, reviews finished plans and suggests new links between actions; HR keeps or removes each one.

Deterministic parts (no AI):

- Recommendation engine: eligibility, scoring, sequencing and 8 validators (schema, access, eligibility, graph, plan rules, evidence, claim, privacy) in [`src/lib/engine.ts`](../../src/lib/engine.ts).
- Learning rule: average change per action and per connection with an 80% band ([`src/lib/evidence.rules.ts`](../../src/lib/evidence.rules.ts)).
- Block Network layout: [`src/lib/block-network.rules.ts`](../../src/lib/block-network.rules.ts).
- Financial impact: [`src/lib/financial.rules.ts`](../../src/lib/financial.rules.ts) and [`src/lib/financial.server.ts`](../../src/lib/financial.server.ts). Financial figures never affect which actions are recommended.

## 4. Repository map

| Path | What it holds |
| --- | --- |
| [`src/routes/`](../../src/routes/) | Pages: Home (`index.tsx`), Action plans (`builder.tsx`), Coach (`coach.tsx`), Follow-up (`followup.tsx`), Insights (`insights.tsx`), My plan for employees (`my-plan.tsx`), Organization (`org.tsx`), Team plans (`hr-plans.tsx`), Financial impact (`financial.tsx`), Block Network (`network.tsx`), Agent Map (`journey.tsx`), System Checks (`tests.tsx`), Audit traces (`audit.tsx`), Block library (`library.tsx`), Users (`admin.tsx`), App customization (`customize.tsx`), User preview (`preview.tsx`), Sign-in (`auth.tsx`) |
| [`src/lib/`](../../src/lib/) | Server logic and pure rules: agents (`agents.server.ts`, `agents.rules.ts`), model connection (`agent-production.server.ts`), engine (`engine.ts`), learning (`evidence.rules.ts`, `block-connections.server.ts`), financial model, access control, and their `*.test.ts` unit tests |
| [`src/components/hu/`](../../src/components/hu/) | HuddleUp interface components: Agent Map, chat panel, Gallup pyramid, financial panels, agent management |
| [`src/components/ui/`](../../src/components/ui/) | Shared interface components (shadcn/ui) |
| [`src/integrations/supabase/`](../../src/integrations/supabase/) | Database client and authentication |
| [`drizzle/migrations/`](../../drizzle/migrations/) | 64 SQL migrations: schema, views, row-level security, functions |
| [`AGENTS.md`](../../AGENTS.md), [`src/lib/AGENTS.md`](../../src/lib/AGENTS.md) | Architecture rules the code follows |
| `roadmap.md` | Planned work |

## 5. Data and privacy

- Synthetic company Harbor & Pine: 12 teams, 120 people, 27 survey waves (February 2024 to May 2026) and 97 simulated action plans. Every simulated plan is flagged `is_simulated` and can be removed with one script.
- Managers see team averages only. Teams with fewer than 5 answers are hidden, and a manager's own answers never count in their team score (`team_q12_scores` view).
- Row-level security is on for all 59 tables. Raw answers are never readable from the browser.
- Health, legal and discipline questions are routed to HR.

## 6. Testing and evaluation

- About 490 unit tests (Vitest), run with `npm test`.
- 48 live System Checks in 5 suites (orchestrator, data, evidence, coach, engine) that call the real agents; results are stored per step and shown on the System Checks page.
- 8 validators run on every plan before the manager sees it.
- Every request is traced end to end (more than 1,280 traced requests by December 8, 2026).
- Risk controls are mapped to the NIST AI Risk Management Framework (govern, map, measure, manage).

## 7. Run it locally

```sh
npm install
npm run dev      # start the app
npm test         # run the unit tests
```

The app needs the Lovable Cloud (Supabase) project and its environment variables; the Azure OpenAI key is stored encrypted in the database, not in the code.

## 8. Limitations

- All data is synthetic, so the app shows how the system works, not its real impact. A pilot with real Q12 results is the next step.
- Dollar figures are estimates from Gallup benchmarks and synthetic team inputs.
- Live agents take a few seconds per answer, and the class Azure resource has rate limits; the Agent Map shows each step while the agents work.

Q12® and Gallup® are Gallup trademarks. HuddleUp is a classroom prototype.

[Back to the deliverables](../README.md)
