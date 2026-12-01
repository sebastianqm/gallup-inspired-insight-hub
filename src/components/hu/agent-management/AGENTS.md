# Agent management console rules
- Packages use bounded streaming ZIP validation, SHA-256 file manifests, explicit Testing-only import and private expiring downloads; exports never establish database backup or restore health.
- Live console consumption paginates production agent_usage metadata behind the Dev guard; totals preserve missing-token report counts, exclude isolated tests and resolve effective pinned/default status without exposing user IDs or conversations.
