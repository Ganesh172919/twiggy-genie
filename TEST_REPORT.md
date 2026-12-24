# Version 1.1 verification — 24 Dec 2026

Environment: Node 24.16.0, Next.js 16.5.3, embedded PGlite for local tests.
No live LLM key or external Postgres connection was configured during this run.

| Check | Result | Evidence |
| --- | --- | --- |
| Unit/service/route/MCP/Genie tests | 53 passed, 6 files | `npm test` |
| TypeScript and Next route types | Passed | `npm run typecheck` |
| Production build | Passed | `npm run build` |
| Actual production HTTP scenarios | 8/8 passed | `evals/results/http-latest.md` and `.json` |
| Dependency audit | 0 known vulnerabilities | `npm audit`; patched nested esbuild override |
| Migration generator after dependency override | Passed, no schema changes | `npm run db:generate` |
| Source/history secret patterns | 0 potential secrets found | `npm run secrets:check` (pattern-based, not exhaustive) |
| Browser console errors | None observed | In-app browser against production localhost |

## Automated functionality coverage

1. Seeded catalogue counts, anonymous API denial and protected-page redirects.
2. Signup, duplicate email, bad/correct login, HTTP-only sessions, profile updates,
   user token creation/listing/revocation, revoked-token denial and logout.
3. Guest profiles, diet/allergy-safe menus, search price/rating/ETA/spice filters,
   invalid input, missing restaurants and quantities.
4. Cart quantity edits/removal/clear, explicit restaurant switching, unsafe dishes,
   wrong city, closed restaurants, Jain restrictions and injected descriptions.
5. Fake/expired/superseded/used confirmations, restored-cart invalidation,
   concurrent duplicate placement, stated budgets and two-step high-value checkout.
6. Order isolation, SSE initial events and disconnect, cancellation and denial after
   delivery; the production simulator reaches DELIVERED with all timeline stages.
7. Required tool names and typed schemas through official MCP clients in modern
   and legacy protocol modes, with the eval-token contract unchanged.
8. Genie consent and multi-turn quantity edits using a scripted model, chat-only
   diet/allergy enforcement across turns, price parsing, explicit English/Hindi
   confirmations and refusals, and the missing-key chat stream.

## Browser checks

Verified on the running production app: navigation from Genie to Browse, safe
restaurant menu, adding Mysore Masala Dosa, six quantity increments to seven,
the ₹2,401 preview, first confirmation without placement, second confirmation
with placement, live progression to preparation, cancellation and order history.
Phone viewport: no horizontal overflow, wrapped navigation and usable form controls.
The final mobile refinement was also checked: the fixed cart shortcut reaches
checkout from long menus, and empty-result notes contain customer-facing guidance
without tool instructions.

## Verification limits

- The mock intent report is a harness self-test, not proof of real LLM quality.
- Real LLM conversations, natural-language clarifications/swaps, provider streaming,
  Hinglish quality and at least 25 real-agent intent evals require a provider key.
- Microphone recognition and speech playback require a supported browser and
  device permissions; no microphone or audible playback was exercised.
- External Postgres migrations, hosted incognito access and uptime through 31 Jan
  require database provisioning, deployment and monitoring. Local PGlite tests
  cannot prove those production properties.

Reproduce code verification with `npm ci` followed by `npm run verify`.
The HTTP runner uses an isolated production server on port 3100 (override with
`HTTP_TEST_PORT`), in-memory storage and an accelerated simulator. It disables
provider keys in that child process and never writes test orders to the live DB.
