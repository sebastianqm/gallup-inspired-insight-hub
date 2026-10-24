# Roadmap

- [x] Implement optional own-key Agent 1 routing, provider/model provenance, and System Checks check
- [ ] Verify direct Anthropic routing — awaiting ANTHROPIC_API_KEY (ANTHROPIC_MODEL optional); no direct-provider live request made
- [x] Run router regression tests (21 passed) and verify three saved gateway/rule chat traces through signed-in UI
- [ ] Diagnose published-app crash ("This page didn't load") that only some managers see on /coach — capture real client error via new reporting endpoint, then fix root cause
- [x] Verified coach works end-to-end on published app for all 5 demo accounts (Emily/Michael/Sarah/David/dev)
- [x] Ruled out: server-side 500s in last hour, corrupt/expired/chunked auth tokens, blocked backend (repro: redirects to /auth, no crash)
