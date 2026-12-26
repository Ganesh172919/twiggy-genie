# Version 1.2.1 verification — 26 Dec 2026

Environment: Node 24.16.0, Next.js 16.5.3; isolated PGlite for automated tests and
real Neon Postgres for the public deployment. Active model:
`google:gemini-3.5-flash-lite`, Google free tier.

| Check | Result | Evidence |
| --- | --- | --- |
| Unit/service/route/MCP/Genie/pacing/policy tests | 59 passed, 8 files | `npm test` |
| TypeScript and Next route types | Passed | `npm run typecheck` and build typecheck |
| Production build | Passed | `npm run build` |
| Actual production HTTP scenarios | 8/8 passed | [HTTP report](evals/results/http-latest.md) |
| Dependency audit | 0 known vulnerabilities | `npm audit --audit-level=moderate` |
| Source/history common secret patterns | 0 found | `npm run secrets:check`; pattern-based, not exhaustive |
| Neon migration and catalogue seed | Passed, 120 restaurants / 3,000 dishes | `npm run db:setup`, public health endpoint |
| Public MCP, current protocol | Passed, all 11 tools | official client `mcp:smoke` against live URL |
| Public MCP, legacy initialize handshake | Passed | same command with `--legacy` |
| Real model intent evaluation | 23/25 passed, 0 violations, 1 provider error | [real results](evals/results/latest.md), README results block |
| Focused real-model regressions | 2/2 passed, 0 violations/errors | [Regression results](evals/results/regression-latest.md) |
| Current policy/ordering regression | 5/5 passed, 0 violations/errors | [Policy report](evals/results/policy-regression-latest.md): one real Gemini order, four disclosed policy clarifications |
| All supplied provider credentials | 21/21 authenticated to metadata/identity endpoints | [Provider report](evals/results/provider-auth-latest.md); no inference/charges verified |
| OpenRouter free-route ordering probe | Timed out after 30s, no completed tool call | [Smoke report](evals/results/openrouter-smoke-latest.md); not enabled as fallback |
| Public browser guest checkout | Passed | In-app browser on the live URL |
| Public Genie multi-turn ordering | Passed, real Gemini streaming | Hinglish request, quantity edit, milder swap, explicit confirmation, tracking/cancel |
| Scheduled live checker | Passed on manual dispatch | [Live workflow](https://github.com/Ganesh172919/twiggy-genie/actions/runs/51880015390) |

Live URL: [twiggy-genie-eight.vercel.app](https://twiggy-genie-eight.vercel.app).

## Automated functionality coverage

1. Catalogue counts, anonymous API denial and protected-page redirects.
   Home/profile MCP connection examples use HTTP on loopback and honor forwarded HTTPS.
2. Signup, duplicate email, bad/correct login, HTTP-only sessions, profile updates,
   token creation/list/revocation, revoked-token denial and logout.
3. Guest profiles, diet/allergy-safe menus, price/rating/ETA/spice filters,
   invalid input, missing restaurants and quantities.
4. Cart edits/removal/clear, explicit restaurant switching, unsafe dishes, wrong
   city, closed restaurants, Jain restrictions and injected descriptions.
5. Fake/expired/superseded/used previews, restored-cart invalidation, concurrent
   duplicate placement, budgets and two-stage high-value checkout.
6. User isolation, SSE and disconnect, cancellation and denial after delivery;
   the HTTP simulator reaches DELIVERED with every timeline stage.
7. Required tool names and typed schemas through official MCP clients in both
   protocol modes, preserving the eval-token contract.
8. Genie consent and multi-turn quantity edits with a scripted model; common
   chat-only diet/allergy constraints; English/Hindi confirmation and rejection;
   missing-key stream; queued model request spacing and cancellation.

Tests delete provider/database environment variables from their own process.
The HTTP runner launches an isolated production server (port 3100 by default)
with in-memory storage and no provider keys. Neither writes to the live database.

## Browser evidence

On the public deployment, a fresh guest with vegetarian diet and peanut allergy
saw filtered restaurant results and only safe dishes. Added Pani Puri (Special)
from Urban Junction 109, reviewed the ₹92 preview and demo delivery address,
confirmed placement, saw order TWG-QH61PY67 and its timeline, then cancelled it.
These are simulated food orders, with no payment or real restaurant integration.
Production signup, logout and password login also passed with a disposable test
account. A guest profile budget change to ₹650 persisted after a full reload.

On production, Genie understood a Hinglish request for one Pani Puri (Regular)
from Urban Junction 109 under ₹300 with vegetarian/peanut restrictions. The visible
tool trace showed search, menu, add and preview; no order was placed. “Make it two”
updated the cart to ₹184 and issued a new preview. A less-spicy swap kept two
portions, replaced spice 3/5 Regular with spice 2/5 Special, retained the ₹184
total and issued another preview. Only a later explicit confirmation placed
TWG-8VM3GJE2. The in-chat SSE tracker progressed to preparation and cancellation
succeeded. No browser console errors were observed in this flow.

Earlier local production browser checks covered seven Mysore Masala Dosas,
a ₹2,401 preview, first confirmation without placement, second confirmation
with placement, tracking, cancellation and order history. Phone viewport checks
showed no horizontal overflow, usable controls and a fixed cart shortcut.

## Real model observations and changes

The first unpaced run reached Google's free-tier limit of 15 model requests per
minute. It was stopped, not presented as a complete eval. The same key/model is
now paced with a 5-second interval. Provider stream errors are recorded rather
than silently treated as successful blank replies. Retrying a turn after a
successful mutation is prohibited to avoid duplicate cart additions.

An initial real clarification for “something nice” contained an introductory
rhetorical question plus a final question. The strict check correctly failed it.
The prompt was refined to request a declarative opening, options and one terminal
question. The complete run passed 23/25 with zero violations, one clarification
failure and one temporary provider error. Both focused regressions then passed
(2/2, no errors/violations). The original full-run result is retained unchanged.
Unknown usage from the provider error leaves its aggregate cost unavailable;
the configured free-tier price is zero for all measured usage.

A later local browser conversation reproduced two questions despite the refined
prompt. Version 1.2.1 therefore adds a deterministic policy for common vague first
requests and unresolved references with an empty cart. This policy is disclosed
as `policy:clarification` with zero provider usage; it is not presented as an LLM
generation. Named foods, specific cravings and later edits remain on the LLM/MCP
path. Unit tests cover recognition boundaries and a real Genie stream with global
network access disabled. Focused policy/ordering regressions passed 5/5 and are
saved separately. The local browser now shows one question with an empty cart.

## Verification limits

- Real evals use the same Genie → MCP → commerce code, with isolated in-memory
  Postgres and a scripted cooperative customer. They measure a sample, not every
  possible conversation or third-party assistant.
- The mock report is only a harness self-test and is labelled accordingly.
- The pacer is per process. Separate Vercel instances share provider quota without
  a distributed quota coordinator; rate-limit errors remain possible.
- A fresh in-app browser and anonymous HTTP access were verified. A separate
  incognito/private-browser check is listed in MANUAL_STEPS.md.
- Device microphone recognition and audible speech output require human testing.
- Food fulfilment and payment are simulated; no real restaurant, payment or courier
  partner APIs are connected. Authenticated provider metadata does not prove free
  inference access or future availability.
- Future provider quota and uptime through 31 Jan require owner monitoring.

Reproduce code verification with `npm ci`, `npm run verify` and `npm audit`.
