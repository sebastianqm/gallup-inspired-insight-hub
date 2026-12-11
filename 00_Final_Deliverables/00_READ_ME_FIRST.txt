HUDDLEUP · GALLUP CASE COMPETITION · GROUP 2
Final deliverables for DNSC 6317 Business Analytics Practicum
The George Washington University School of Business · December 2026
Team: Juan Sebastian Martinez Quintero, Sneha Sanjay Pisal, Henry Polk, Sowmya Vara

All data in HuddleUp is synthetic (the fictional retailer Harbor & Pine). It is not Gallup data.


1. WHAT IS IN THIS FOLDER
-------------------------

01_Presentation/HuddleUp_Case_Presentation.pdf
    The case presentation we deliver to the judges: 11 main slides for a 15-minute pitch
    that opens with a 48-second video on slide 2 (problem, solution, live demo, trust,
    action blocks, Block Network, business value, traction and roadmap, close) and a
    22-slide technical appendix (A1 to A22, slides 12 to 33). The original PowerPoint,
    with the video and the speaker notes, is on the Downloads (Releases) page of this
    repository. Appendix notes hold a 30-second technical defense.
    Where to find each slide requirement:
      - Bibliography (APA): Appendix A22, slide 33.
      - Numbered and described figures and tables: Figures 1 to 4 (slides 5, 7, 8, 9),
        Figures A1 to A6, A8 and A13 to A16, and Tables A1 to A4 (slides 18, 29, 30, 31).
      - Axis labels on plots: Figure 4 (slide 9).
      - Page numbers: every slide, bottom right.
      - Risks, assumptions and limitations: Appendix A20, slide 31.
      - Abbreviations and definitions: Appendix A21, slide 32 (also defined at first use).
      - Connection to the GW OpenAI API: Appendix A17, slide 28.

02_Poster/HuddleUp_Poster_48x36.jpg
    Our research poster (48 x 36 inches): business question, Gallup context, how plans
    are built, the AI agents, the Block Network, how the system learns, results, business
    case, trust (NIST AI RMF), limits and references.

03_Video/HuddleUp_Intro_Video_1080p.mp4
    The 48-second intro video that opens the presentation. The 4K original is on the
    Downloads (Releases) page.

04_Software/README.md
    The software README, with a table of contents: how to open the app, how HuddleUp
    connects to the GW OpenAI API (GW class Azure OpenAI resource, gpt-5-mini),
    architecture, a map of the code, data and privacy, testing, and limitations.

05_Technical_Diagrams/README.md
    The appendix diagrams (system blueprint, the three data models, ingestion,
    retrieval, agent topology, handoff, engine, memory and learning). GitHub draws
    them on the page.


2. SOFTWARE: HOW TO OPEN IT
---------------------------

Live app:        https://gallup-inspired-insight-hub.lovable.app
Built with:      Lovable (TanStack Start, React, TypeScript) on Lovable Cloud (Supabase PostgreSQL)
AI provider:     GW class Azure OpenAI resource "GW Azure Class"
                 endpoint https://gw-sb-02.openai.azure.com/ · deployment gpt-5-mini
                 (details in 04_Software/README.md, section 2)
                 To view or change it: sign in as Dev Reviewer and open AI Agents
                 Management, Provider accounts. Azure is the default for all four agents.


3. DEMO ACCOUNTS
----------------

>>> START HERE <<<

  EMILY CARTER · store manager (manager view)
    Email:     emily.carter@harborpine.demo
    Password:  Huddle-Emily-2026
    Team:      Uptown Store Floor (T02), 11 people
    What to check (about 5 minutes):
      1. Home: where Emily's team stands and where to start (recognition, Q04).
      2. Action plans: build a plan, see the recommended actions and "Why this plan?".
      3. Coach: Lucia, the AI coach, helps her prepare the first action.
      4. Ask HuddleUp: ask a question about the team's results (Diego, the AI analyst).
      5. Follow-up: past plans and the change in the team's score.

  DEV REVIEWER · developer (leader and technical view)
    Email:     dev@harborpine.demo
    Password:  Huddle-Dev-2026
    What to check (about 5 minutes):
      1. Team plans: every team's plans, follow-up results and new links.
      2. Financial impact: estimated benefit, cost and return per team.
      3. Block Network: how the links between actions grow (press play).
      4. Agent Map: live calls of the four AI agents.
      5. System Checks and Audit: tests that call the live agents, and every traced request.
      6. AI Agents Management, Provider accounts: the GW Azure OpenAI connection.
    Note: the developer role cannot open the manager pages (Home, Action plans,
    Follow-up). Use Emily for those.

Other accounts in the app
  Managers (manager view of other teams):
    michael.johnson@harborpine.demo   Michael Johnson   Customer Care East (T03)
    sarah.mitchell@harborpine.demo    Sarah Mitchell    Merchandising (T05)
    david.thompson@harborpine.demo    David Thompson    E-commerce Ops (T09)
    manager.test@huddleup.dev         Test Manager      Downtown Store Floor (T01)
  Employees (see only their team's plan and answer pulses):
    jessica.brown@harborpine.demo     Jessica Brown     Uptown Store Floor (T02)
    kevin.wilson@harborpine.demo      Kevin Wilson      Customer Care East (T03)
    ashley.davis@harborpine.demo      Ashley Davis      Merchandising (T05)
    brian.miller@harborpine.demo      Brian Miller      E-commerce Ops (T09)
  Team members' own accounts (sign in with Google, no password):
    ***@gmail.com                     Sebastian Martinez
    ***@gmail.com                     Henry Polk


4. NOTES
--------

- Data: 12 teams, 120 people, 27 survey waves (February 2024 to May 2026) and 97
  simulated action plans, all synthetic. Teams with fewer than 5 answers are hidden.
- AI answers take a few seconds; the Agent Map shows which agent is working.
- Q12 and Gallup are Gallup trademarks. HuddleUp is a classroom prototype.
