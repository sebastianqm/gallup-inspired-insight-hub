# HuddleUp technical diagrams (Mermaid source)

Source code for the diagrams in the technical appendix (slides A1 to A16). Paste any block into a Mermaid renderer (for example mermaid.live, GitHub or Notion) to redraw it. Every table, column and rule comes from the live app as of December 9, 2026: Supabase PostgreSQL schema (migrations 0000 to 0063), `src/lib/agents.server.ts`, `src/lib/engine.ts`, `src/lib/evidence.rules.ts`, `src/lib/agent-production.server.ts` and `src/lib/block-connections.server.ts`.

Color convention used in the slides: green = code and data (no AI), purple = calls to the AI model (GPT-5 mini on GW Azure OpenAI), mint = people.

---

## A1. System blueprint

```mermaid
flowchart LR
  subgraph SRC[Sources]
    Q12[Client survey, Q12 results<br/>CSV today, API next]
    LIB[Block Library<br/>CSV import and HR edits]
    FIN[Finance inputs<br/>pay, turnover, absence]
  end
  subgraph DB[Supabase PostgreSQL]
    T[59 tables, RLS on all<br/>48 policies]
    V[7 views<br/>team_q12_scores hides n < 5]
    FTS[GIN full-text index<br/>44 sources]
  end
  subgraph TOOLS[Tools, no AI]
    SIG[Signal: focus item]
    REC[Recommender + Action Graph]
    VAL[8 validators]
    EVR[Evidence rule, 80% band]
    FM[Financial model]
  end
  subgraph AI[AI agents, GPT-5 mini on Azure OpenAI]
    ORC[Orchestrator]
    DATA[Data agent - Diego]
    EVI[Evidence + Explainer]
    COA[Coach - Lucia]
  end
  subgraph PEOPLE[People]
    HR[Leaders and HR]
    MGR[Managers]
    EMP[Employees]
    DEV[Dev team]
  end
  SRC --> DB --> TOOLS --> AI --> PEOPLE
  AI -. every request .-> TRACE[(traces + agent_usage)]
```

## A2. Data model 1: survey core

```mermaid
erDiagram
  teams ||--o{ employees : "team_id"
  teams ||--o{ survey_answers : "team_id"
  employees ||--o{ survey_answers : "employee_id"
  survey_waves ||--o{ survey_answers : "wave_id"
  q12_items ||--o{ survey_answers : "item_id"
  teams ||--o{ signals : "team_id"
  teams ||--|| team_financials : "team_id"
  teams ||--o{ profiles : "team_id"
  employees ||--o{ profiles : "employee_id"
  survey_answers ||..o{ team_q12_scores : "aggregated by view"

  teams {
    text team_id PK
    text name
    text location
    int headcount
    text manager_id
  }
  employees {
    text employee_id PK
    text team_id FK
    bool is_manager
    text tenure_band
    date hire_date
    date termination_date
  }
  survey_answers {
    text response_id PK
    text employee_id FK
    text team_id FK
    text wave_id FK
    text item_id FK
    int score "1 to 5"
  }
  survey_waves {
    text wave_id PK
    text wave_type
    date wave_date
  }
  q12_items {
    text item_id PK "Q01 to Q12"
    text short_label
    text level "4 needs"
  }
  team_q12_scores {
    text team_id
    text wave_id
    text item_id
    int respondents
    numeric mean_score "NULL when n < 5"
    numeric favorable_pct "score 4 or 5"
    bool suppressed
  }
  signals {
    text signal_id PK
    text team_id FK
    text metric_id "focus item"
    numeric baseline_value
    numeric company_value
    numeric delta
    int respondents
  }
  team_financials {
    text team_id PK
    numeric avg_salary
    numeric annual_turnover
    numeric absence_days_per_employee
  }
  profiles {
    uuid id PK
    text team_id FK
    text employee_id FK
  }
```

## A3. Data model 2: plans, actions and learning

```mermaid
erDiagram
  signals ||--o{ plans : "signal_id"
  plans ||--o{ plan_blocks : "plan_id"
  blocks ||--o{ plan_blocks : "block_id"
  plans ||--o{ plan_recommendations : "plan_id"
  blocks ||--o{ plan_recommendations : "block_id"
  plans ||--o{ plan_member_activity : "plan_id"
  plans ||--o{ plan_followups : "plan_id"
  plans ||--o{ plan_pulse_answers : "plan_id"
  plans ||--o{ outcomes : "plan_id"
  plans ||--o{ events : "plan_id"
  blocks ||--o{ block_edges : "from_block_id"
  blocks ||--o{ block_edges : "to_block_id"
  plans ||..o{ block_learning_jobs : "plan_id (no key)"
  block_learning_jobs ||..o{ block_connection_events : "job"
  blocks }o..o{ sources : "evidence_source_ids"

  plans {
    text plan_id PK
    text signal_id FK
    text team_id FK
    text focus_item
    text status
    text recommender_version
  }
  plan_blocks {
    text plan_id FK
    int position
    text block_id FK
    text decision
    numeric score_final
    date due_date
    text completion_status
  }
  plan_recommendations {
    text plan_id FK
    int rank
    text block_id FK
    numeric score_relevance
    numeric score_evidence
    numeric score_effort
    numeric score_learned
    numeric score_final
    text manager_action
  }
  blocks {
    text block_id PK
    text q12_item
    text objective
    text instructions
    int duration_minutes
    text measurement
    text_array evidence_source_ids
    jsonb eligibility_rules
    text maturity
    text status
  }
  block_edges {
    text from_block_id FK
    text to_block_id FK
  }
  sources {
    text source_id PK
    text citation
    text summary
    tsvector tsv "GIN index"
  }
  plan_followups {
    text plan_id FK
    numeric baseline_score
    numeric pulse_score
    numeric delta
    int n_pulse
    bool comparable
  }
  outcomes {
    text plan_id FK
    text metric_id
    int window_days
    numeric delta
    bool comparable_flag
  }
  block_learning_jobs {
    uuid id PK
    text plan_id
    text status
    uuid lease_token
    jsonb context_snapshot
    jsonb result
  }
  block_connection_events {
    uuid id PK
    text from_block_id
    text to_block_id
    text kind "added, suggested, removed"
    text reason
    jsonb evidence_refs
  }
```

## A4. Data model 3: agents, conversations and memory

```mermaid
erDiagram
  ai_agents ||--o{ ai_agent_versions : "agent_id"
  ai_agents ||--o| ai_agent_production : "agent_id"
  ai_agent_versions ||--o{ ai_agent_production : "prompt and config version"
  ai_agent_production }o..|| ai_provider_accounts : "credential account"
  ai_agents ||--o{ ai_agent_memory : "agent_id"
  traces ||..o{ agent_usage : "trace_id"
  traces ||..o{ chat_messages : "trace_id"
  traces ||..o{ journey_events : "trace_id"
  coach_sessions ||..o{ chat_messages : "session_id + block_id"
  profiles ||--o{ coach_greetings : "user_id"
  profiles ||..o{ coach_memory : "user_id + team_id"

  ai_agents {
    uuid id PK
    text identifier
    text builtin_key
    text status
    int retention_days
  }
  ai_agent_production {
    text agent_key PK
    text mode "builtin or custom"
    uuid agent_id FK
    uuid prompt_version_id
    uuid config_version_id
  }
  ai_provider_accounts {
    uuid id PK
    text provider "azure"
    text endpoint
    text deployment "gpt-5-mini"
    text api_version
    text credential_ciphertext "AES-GCM"
  }
  traces {
    text trace_id PK
    text plan_id
    text request_type
    jsonb inputs
    jsonb module_calls
    jsonb validator_results
    text model_version
  }
  agent_usage {
    uuid id PK
    text trace_id
    text agent
    text provider
    text model
    int input_tokens
    int output_tokens
    numeric cost
    int latency_ms
  }
  chat_messages {
    bigint id PK
    text session_id
    text team_id
    text role
    text agent
    text content
    text trace_id
    text block_id
  }
  coach_sessions {
    uuid coach_session_id PK
    text session_id
    text block_id
    text stage "prepare, run, record"
    int turn_count
    text status
    jsonb notes "up to 5 agreed facts"
  }
  coach_memory {
    uuid memory_id PK
    uuid user_id
    text team_id
    text kind "note, transcript, audio"
    text content
    timestamptz forgotten_at
  }
  ai_agent_memory {
    uuid id PK
    uuid agent_id FK
    uuid conversation_id FK
    text kind
    text content
    text confidence
  }
```

## A5. Ingestion pipeline

```mermaid
flowchart LR
  S[Q12 export from the client's survey tool<br/>CSV now, API next<br/>one row per employee, item, wave] --> M[Map and validate<br/>wave codes W0, W1, W2, monthly history<br/>items Q01 to Q12, scores 1 to 5]
  M --> L[Load<br/>reset demo rows<br/>insert batches of 500 into survey_answers]
  L --> A[View team_q12_scores<br/>managers excluded<br/>favorable = 4 or 5<br/>NULL when n < 5]
  A --> G[Signal<br/>lowest item vs company<br/>Basic Needs first]
  G --> E[Engine and agents<br/>read aggregates only]
  LIB[Block Library CSV + HR edits] --> DB[(PostgreSQL)]
  FIN[HR finance inputs] --> DB
  L --> DB
```

## A6. Retrieval for the Evidence + Explainer agent (no embeddings)

```mermaid
flowchart TB
  Q[Manager question] --> MODE[Pick mode by rules<br/>plan, block, results, question]
  MODE --> PRIV{5 or more answers?}
  PRIV -- no --> HIDE[Results hidden for privacy]
  PRIV -- yes --> PACK
  subgraph PACK[Evidence packet built in code]
    P1[Team signal]
    P2[Plan and block scores]
    P3[Block records]
    P4[Sources linked by ID]
    P5[search_sources: websearch_to_tsquery english<br/>ts_rank, top 5 of 44]
    P6[Block effects with 80% band<br/>results mode only]
  end
  PACK --> LLM[GPT-5 mini explains<br/>JSON schema, cites SRC IDs]
  LLM --> CHK{Checks in code<br/>packet sources only<br/>packet numbers only<br/>plan order, no causal words}
  CHK -- pass --> ANS[Answer with citations]
  CHK -- fail --> RETRY[One retry with feedback]
  RETRY --> CHK2{Pass?}
  CHK2 -- yes --> ANS
  CHK2 -- no --> FB[Safe list: block names and linked sources from the database]
```

Chunking: one curated source equals one record (citation plus summary), never split. Index: generated `tsvector` (English) with a GIN index. Query: question words longer than 3 letters joined with OR.

## A8. Agent topology

```mermaid
flowchart LR
  CHAT[Ask HuddleUp chat] --> ORC[Orchestrator<br/>rules, model, rules]
  WHY[Why this plan? button] -. rule .-> EVI
  PANEL[Coach panel] -. rule .-> COA
  CLOSED[Plan closed] --> BLK[Block agent, background<br/>review + connection learning]
  ORC --> DATA[Data agent - Diego]
  ORC --> EVI[Evidence + Explainer]
  ORC --> COA[Coach - Lucia]
  COA -. handoff .-> DATA
  COA -. handoff .-> EVI
  DATA --> VAL[Validators and answer checks]
  EVI --> VAL
  COA --> VAL
  VAL --> MGR[Manager decides]
  BLK --> HR[HR keeps or removes]
  subgraph RT[Shared runtime]
    CA[callAssigned: assigned Azure connection<br/>3 spaced retries on HTTP 429<br/>Azure backup, then rules]
  end
  ORC -.-> CA
  DATA -.-> CA
  EVI -.-> CA
  COA -.-> CA
  BLK -.-> CA
```

## A13. Handoff from Diego to Lucía inside the Coach panel

```mermaid
sequenceDiagram
  participant M as Manager
  participant P as Coach panel (rules)
  participant D as Data agent - Diego
  participant DB as Database
  participant L as Coach - Lucia
  M->>P: How has recognition changed?
  P->>P: coachHandoff() detects a data question
  P->>D: handoff question (same trace ID)
  D->>DB: one read-only SELECT on team_q12_scores
  DB-->>D: rows (own team, 5+ answers)
  D-->>M: answer as Diego, numbers from the rows only
  P->>L: analyst_just_said = Diego's answer
  L-->>M: interprets, links to the plan step, asks one question
  Note over P,L: One trace: rule coach_panel, data via coach_handoff, coach
```

## A14. Deterministic plan engine

```mermaid
flowchart TB
  E1[Eligible blocks<br/>active, respondents, team size] --> E2[Score each block<br/>0.4 relevance + 0.3 evidence + 0.2 effort + 0.1 learned]
  E2 --> E3[Pick a starter<br/>targets focus item, Basic Needs first]
  E3 --> E4[Add along Action Graph<br/>score + 0.1 x link strength<br/>max one trial link]
  E4 --> E5[Plan: 1 to 3 blocks + fixed follow-up]
  E5 --> V{8 validators<br/>schema, access, eligibility, graph,<br/>plan rules, evidence, claim, privacy}
  V -- pass --> OK[Plan shown to the manager]
  V -- fail --> FIX[Rejected or flagged]
```

## A15. Memory layers

```mermaid
flowchart TB
  T[Turn: last messages<br/>follow-ups and language] --> S[Session: coach_sessions<br/>stage + up to 5 agreed facts<br/>closes on step change, 24 h idle, turn limit]
  S --> MM[Manager memory: coach_memory<br/>notes, transcripts, audio<br/>last 20 read, forget sets forgotten_at]
  MM --> AM[Agent memory: ai_agent_memory<br/>Agent Lab facts, full-text index]
  AM --> R[Record: traces, agent_usage, journey_events<br/>audit only, never fed back]
```

## A16. Continuous learning

```mermaid
flowchart LR
  subgraph LOOP[Results loop, code only]
    A[Plan runs] --> B[Follow-up pulse after 6 weeks]
    B --> C[Outcome: change vs baseline]
    C --> D[Evidence rule<br/>from 3 results<br/>consistent if abs avg > 1.28 x SD / sqrt n]
    D --> E[Learned score + link strength]
    E --> A
  end
  subgraph LINKS[Link learning, AI suggests, HR decides]
    F[Plan closed] --> G[Learning job with lease]
    G --> H[Context: sequence, links, sources, results]
    H --> I[GPT-5 mini suggests up to 3 links]
    I --> J{Checks: known, active, new,<br/>allowed, early signal or better}
    J --> K[HR keeps or removes<br/>trial link, max one per plan]
  end
```

---

[Back to the deliverables](../README.md)
