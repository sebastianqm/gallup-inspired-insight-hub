# HuddleUp

**HuddleUp turns a team's Q12 engagement survey results into a short plan of research-backed manager actions, coaches the manager through it with AI agents, and checks with a follow-up pulse whether it worked.**

Gallup Case Competition, Group 2 · DNSC 6317 Business Analytics Practicum · The George Washington University School of Business · December 2026

Author: Juan Sebastian Martinez Quintero · Co-participants: Henry Polk, Sneha Pisal and Sowmya Vara · Academic supervisor: Johnston Hall (GitHub: [jphall663](https://github.com/jphall663))

> All data in HuddleUp is synthetic (the fictional retailer Harbor & Pine). It is not Gallup data.

---

## Start here

You do not need any technical background to explore this project. Pick what you want to do:

| I want to... | Open this |
| --- | --- |
| See the presentation | [Presentation (PDF)](00_Final_Deliverables/01_Presentation/HuddleUp_Case_Presentation.pdf) |
| See the poster | [Poster (image)](00_Final_Deliverables/02_Poster/HuddleUp_Poster_48x36.jpg) |
| Watch the intro video (48 seconds) | [Video](00_Final_Deliverables/03_Video/) |
| Try the app | [Live app](https://gallup-inspired-insight-hub.lovable.app), with the demo accounts in [00_READ_ME_FIRST.txt](00_Final_Deliverables/00_READ_ME_FIRST.txt) |
| Understand how the software works and connects to the GW OpenAI API | [Software guide](00_Final_Deliverables/04_Software/README.md) |
| See the technical diagrams (architecture, data model, AI agents) | [Technical diagrams](00_Final_Deliverables/05_Technical_Diagrams/README.md) |
| Download the original files (PowerPoint, 4K video, full submission zip) | [Downloads page](https://github.com/sebastianqm/gallup-inspired-insight-hub/releases/latest) |

Every final deliverable lives in one folder: **[00_Final_Deliverables](00_Final_Deliverables/)**. Everything else in this repository is the app's code.

---

## What HuddleUp does

A company's engagement survey shows where each team stands. HuddleUp helps the manager act on it, in four steps:

1. **Spot it.** The manager sees where to start, following the order of needs in Gallup's 12-question survey (Q12).
2. **Plan together.** One click gives 1 to 3 proven actions. The team sees the plan, marks its part done and messages the manager.
3. **Get ready.** Lucía, the AI coach, helps the manager prepare the conversation. Diego, the AI analyst, brings the team's numbers.
4. **Prove it.** A follow-up pulse checks the change, and leaders see the return per team.

The AI suggests; the manager decides. Tools compute every number; the AI only explains.

---

## How HuddleUp connects to the GW OpenAI API

Every AI call goes to the GW class Azure OpenAI resource.

| Setting | Value |
| --- | --- |
| Connection name in the app | GW Azure Class |
| Endpoint | `https://gw-sb-02.openai.azure.com/` |
| Deployment (model) | `gpt-5-mini` |
| API version | `2024-12-01-preview` |

All model calls go through one function, [`callAssigned`](src/lib/agent-production.server.ts), on the connection assigned to each agent. The API key is stored encrypted in the database, never in the code. Full details: [Software guide, section 2](00_Final_Deliverables/04_Software/README.md#2-how-huddleup-connects-to-the-gw-openai-api).

---

## What is in this repository

| Folder or file | What it holds | Who it is for |
| --- | --- | --- |
| [`00_Final_Deliverables/`](00_Final_Deliverables/) | Presentation, poster, video, software guide and technical diagrams | Everyone |
| [`src/`](src/) | The app's code: pages, AI agents and the rules that build plans | Developers |
| [`src/routes/`](src/routes/) | One file per page of the app (Home, Action plans, Coach, Block Network, Agent Map) | Developers |
| [`src/lib/`](src/lib/) | AI agents, recommendation engine, learning rules, financial model and their tests | Developers |
| [`drizzle/migrations/`](drizzle/migrations/) | Database structure: tables, views, security rules | Developers |
| [`supabase/`](supabase/) and [`tests/`](tests/) | Database settings and a database test | Developers |
| [`public/`](public/) | Small files the app serves, such as its icon | Developers |
| [`AGENTS.md`](AGENTS.md) | Architecture rules the code follows | Developers |
| [`roadmap.md`](roadmap.md) | Planned work | Everyone |
| [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE) | Authorship, copyright and credits | Everyone |
| `package.json` and other files at the top level | Settings to build and run the app | Developers |

The most important code files:

| File | What it does |
| --- | --- |
| [`src/lib/agents.server.ts`](src/lib/agents.server.ts) | The four AI agents: orchestrator, data agent, evidence agent and coach |
| [`src/lib/engine.ts`](src/lib/engine.ts) | Builds and checks each plan with no AI: scoring, sequencing and 8 validators |
| [`src/lib/evidence.rules.ts`](src/lib/evidence.rules.ts) | The learning rule: when a result counts as evidence |
| [`src/lib/agent-production.server.ts`](src/lib/agent-production.server.ts) | The connection to the GW Azure OpenAI API |
| [`src/lib/block-connections.server.ts`](src/lib/block-connections.server.ts) | Suggests new links between actions after each plan closes |

---

## For developers: run it locally

```sh
npm install
npm run dev      # start the app
npm test         # run the unit tests
```

The app needs its Lovable Cloud (Supabase) project and environment variables. It was built with [Lovable](https://lovable.dev) (TanStack Start, React, TypeScript, Tailwind) on Lovable Cloud (Supabase PostgreSQL and authentication). Continue developing it in the [Lovable editor](https://lovable.dev/projects/bbdbd321-c479-4b9a-8778-69607d07eb5f); changes pushed to `main` sync back to Lovable.

---

## Authorship and academic context

**Project author: Juan Sebastian Martinez Quintero**

**A GWU (The George Washington University) project for Gallup.**

**Academic supervisor: Johnston Hall (jphall@gwu.edu, GitHub: [jphall663](https://github.com/jphall663)).**

**Co-participants: Henry Polk, Sneha Pisal and Sowmya Vara.**

Copyright (c) 2026 Juan Sebastian Martinez Quintero. All rights reserved over
the original contributions of his authorship. See [`LICENSE`](./LICENSE) for
the conditions and [`NOTICE`](./NOTICE) for credits and third-party rights.

These marks document the project's declared authorship; they do not
technically prevent copying and do not claim official endorsement by GWU or
Gallup. Third-party marks, research, dependencies and code keep their own
rights holders and licenses. The academic context does not imply any transfer
of rights.

---

Q12® and Gallup® are Gallup trademarks. HuddleUp is a classroom prototype.
