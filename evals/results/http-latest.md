# Production HTTP regression report

2026-12-24T12:39:54.723Z · 8/8 scenarios passed · 15.3 seconds.

isolated production server, no live LLM.

| Scenario | Result |
| --- | --- |
| Seeded health, anonymous access and protected pages | PASS |
| Signup, duplicate rejection, login, profile, token revocation and logout | PASS |
| Guest profile, search filters, safe menu and input validation | PASS |
| Cart safety, edits, restored-cart invalidation and explicit restaurant switch | PASS |
| Preview, high-value second confirmation, SSE, cancellation and cross-user isolation | PASS |
| Live simulator reaches delivered and prevents late cancellation | PASS |
| Eval contract and official MCP client in both protocol modes | PASS |
| Chat missing-key stream and cross-site auth protection | PASS |

Live LLM quality, microphone input and hosted uptime require separate verification.
