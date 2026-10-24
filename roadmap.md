# Roadmap

- [ ] Configure optional own-key Agent 1 routing and verify three chat traces — direct-provider verification awaits ANTHROPIC_API_KEY
- [ ] Run router regression tests and verify gateway/rule paths through chat
- [ ] Diagnose published-app crash ("This page didn't load") that only some managers see on /coach — capture real client error via new reporting endpoint, then fix root cause
- [x] Verified coach works end-to-end on published app for all 5 demo accounts (Emily/Michael/Sarah/David/dev)
- [x] Ruled out: server-side 500s in last hour, corrupt/expired/chunked auth tokens, blocked backend (repro: redirects to /auth, no crash)
