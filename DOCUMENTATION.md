# Twiggy Genie — Project Documentation

Release: **1.2.1**

Verification evidence recorded: **26 December 2026**

This is the consolidated setup, operation and handover guide. Detailed design
decisions remain in [ARCHITECTURE.md](ARCHITECTURE.md), and measured checks remain
in [TEST_REPORT.md](TEST_REPORT.md).

## Project links

| Resource | Link |
| --- | --- |
| Public repository | [Ganesh172919/twiggy-genie](https://github.com/Ganesh172919/twiggy-genie) |
| Live application | [twiggy-genie-eight.vercel.app](https://twiggy-genie-eight.vercel.app) |
| Public health endpoint | [Production health](https://twiggy-genie-eight.vercel.app/api/health) |
| MCP endpoint | `https://twiggy-genie-eight.vercel.app/mcp` |
| GitHub checks | [Actions](https://github.com/Ganesh172919/twiggy-genie/actions) |
| Local development | `http://localhost:3000` or `http://127.0.0.1:3000` |

The repository was created on **21 December 2026 at 7:39:54 PM IST**, after the
brief unlocked. The recorded submission status is **prepared, awaiting the
owner's declaration and final submission**. Creating or pushing this document
does not submit the competition form.

## 1. What the project does

Twiggy Genie combines three parts:

1. A commerce backend for 120 restaurants and 3,000 dishes across six Indian cities.
2. An authenticated remote MCP server exposing catalogue, cart and order tools.
3. A web ordering agent using the same MCP handlers, with streaming replies,
   visible tool calls, cart previews and live order tracking.

Users can also browse restaurants and complete checkout without an LLM.

**Food fulfilment and payment are simulated**, as required by the brief. The app
does not purchase real food, capture payments or dispatch couriers. Those
capabilities require real merchant, payment and delivery integrations.

## 2. Technology and structure

| Area | Implementation |
| --- | --- |
| Web application and API | Next.js 16.5.3, React, TypeScript, Node 24 |
| Production storage | Neon Postgres with Drizzle ORM |
| Local storage without a database URL | Embedded PGlite in `.data/pglite` |
| MCP | Official MCP SDK, Streamable HTTP, bearer token per user |
| Agent | AI SDK 7, Gemini 3.5 Flash Lite |
| Deployment | Vercel, with Singapore application/database configuration |
| Verification | Vitest, production HTTP scenarios, official MCP clients, intent evaluations |

Important entry points:

- [Commerce services](src/lib/commerce/) contain the business rules.
- [MCP implementation](src/lib/mcp/) wraps the shared commerce services.
- [Agent runner](src/lib/agent/genie.ts) connects to those MCP handlers.
- [Clarification policy](src/lib/agent/clarification.ts) handles a conservative
  subset of vague first requests.
- [Database schema](src/lib/db/schema.ts) defines persisted entities.
- [Route handlers and pages](src/app/) provide the web and REST interfaces.

## 3. Local setup

Install **Node.js 24.x**, clone the repository and enter its directory:

```powershell
git clone https://github.com/Ganesh172919/twiggy-genie.git
Set-Location twiggy-genie
npm ci
if (!(Test-Path .env.local)) {
    Copy-Item .env.example .env.local
}
```

Edit the existing `.env.local` privately. Minimum settings for Genie are:

```dotenv
GENIE_MODEL=google:gemini-3.5-flash-lite
GOOGLE_GENERATIVE_AI_API_KEY=YOUR_SERVER_SIDE_KEY
GENIE_MIN_MODEL_INTERVAL_MS=5000
```

Then start the application:

```powershell
npm run dev
```

Open `http://localhost:3000`. The development server must remain running while
using that local address. The deployed Vercel application operates independently
of the local process.

### Database selection

- With no `DATABASE_URL`, local development uses PGlite and initializes the
  catalogue automatically.
- With `DATABASE_URL`, local requests use that configured Postgres database.
- `npm run db:setup` applies migrations and seeds the configured database.
- `DATABASE_URL_UNPOOLED`, when supplied, is preferred for migrations and their
  session-scoped advisory lock. Runtime queries use the pooled `DATABASE_URL`.
- Tests and intent evaluations use isolated in-memory databases by default.
  The eval option `--use-database` explicitly opts into the configured database.

### Environment settings

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres runtime connection; empty locally selects PGlite |
| `DATABASE_URL_UNPOOLED` | Optional direct migration connection |
| `GENIE_MODEL` | Provider/model identifier; deployed model is `google:gemini-3.5-flash-lite` |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Server-side Google credential; `GEMINI_API_KEY` is an accepted alias |
| `GENIE_MIN_MODEL_INTERVAL_MS` | Model call spacing; default 5,000 ms per process |
| `ORDER_SIM_SPEED` | Simulation speed multiplier; default 5 |
| `CONFIRMATION_TTL_SECONDS` | Preview lifetime; default 600 seconds |
| `EVAL_TOKEN_ENABLED` | Keep `true` for competition reviewers |
| `GENIE_PRICE_INPUT_PER_M`, `GENIE_PRICE_OUTPUT_PER_M` | Optional evaluation token-price overrides |

See [.env.example](.env.example) for the complete template, including alternative
provider configuration. Actual environment files and the private
`.data/provider-keys.json` inventory are excluded from Git and deployment uploads.

## 4. Using the application

### Accounts and test access

Choose **Start ordering as a guest** to create an isolated account without a
password. Select the city, diet, allergens and default budget first.

To exercise password login, create a disposable account with the signup form and
a password of at least eight characters, log out and sign in again. There are no
shared administrator credentials or shared test carts.

### Genie ordering

A typical request is:

> Something spicy under ₹300, within 30 minutes, no peanuts; I am vegetarian.

The expected flow is:

1. Search for eligible dishes and inspect the visible tool calls.
2. Build or edit the cart.
3. Show a preview with items, quantities, total, ETA and delivery address.
4. Wait for a later explicit confirmation before placing the order.
5. Require another separate confirmation when the total exceeds ₹2,000.
6. Show tracking and allow cancellation before out-for-delivery.

Use phrases such as `make it two` or `swap this for something less spicy` for
later cart edits. Every cart change invalidates the previous preview.

### Direct ordering

Open **Browse**, apply search/price/rating/ETA filters, inspect a safe menu, add
items and use **Review order**. Direct checkout uses the same commerce guardrails
and high-value confirmation protocol.

### Clarification policy

Common vague opening requests and unresolved references, with an empty cart and
no prior conversation, receive one deterministic clarification question.
This path makes no provider request and does not mutate the cart. It is labelled
`policy:clarification` in evaluation JSON.

Specific food requests, cravings, existing carts and later conversation turns
use the normal LLM/MCP path. Other ambiguous phrasings still depend on the model.

## 5. Architecture and data model

```mermaid
flowchart TD
    UI["Browser: Genie or Browse"] --> APP["Next.js routes"]
    APP --> AGENT["Genie: clarification policy or LLM"]
    AGENT <--> MODEL["Gemini"]
    AGENT --> MCP["Shared MCP handlers"]
    CLIENT["External MCP client"] --> PUBLIC["/mcp + user bearer token"]
    PUBLIC --> MCP
    MCP --> COMMERCE["Commerce services and guardrails"]
    APP --> COMMERCE
    COMMERCE --> DB["Postgres / local PGlite"]
```

| Entities | Responsibility |
| --- | --- |
| `users`, `profiles` | Identity, address, diet, allergens and budget |
| `sessions`, `api_tokens` | Browser sessions and revocable MCP credentials |
| `restaurants`, `dishes` | Seeded catalogue and sanitized descriptions |
| `carts`, `cart_items` | Per-user cart with a revision counter |
| `order_confirmations` | Expiring, user-scoped previews bound to the cart and address |
| `orders`, `order_items`, `order_events` | Order snapshots and simulated lifecycle history |

The simulator advances orders when they are read. Tracking uses SSE, so the
application does not need a permanently running background worker.

The main design trade-offs are one restaurant per cart, approximate distance-based
ETAs, bearer authentication instead of OAuth, a per-process rate limiter, and
simulated fulfilment. See [ARCHITECTURE.md](ARCHITECTURE.md) for the full rationale.

## 6. API and required MCP contract

The required test-token endpoint is:

```text
POST /api/eval/token
```

Example JSON profile:

```json
{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}
```

It creates a fresh user and returns a `token`, usable as the bearer credential
at `/mcp`. Keep that token private.

A PowerShell example:

```powershell
$twiggyToken = Invoke-RestMethod -Method Post -Uri 'https://twiggy-genie-eight.vercel.app/api/eval/token' -ContentType 'application/json' -Body '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Configure an MCP client with the endpoint
`https://twiggy-genie-eight.vercel.app/mcp` and an `Authorization: Bearer` header
containing the returned token. [README.md](README.md) contains client
configuration examples and the complete REST route table.

### Exact required tool names

| Tool | Purpose |
| --- | --- |
| `search_restaurants` | Find eligible restaurants and dishes |
| `get_menu` | Retrieve a restaurant's filtered menu |
| `add_to_cart` | Add an allowed dish to the user's cart |
| `view_cart` | Read quantities, totals and ETA |
| `preview_order` | Produce a preview and confirmation ID |
| `place_order` | Place using a valid confirmation ID and any required extra acknowledgement |
| `track_order` | Read current simulated status and timeline |
| `cancel_order` | Cancel an eligible order |

Additional tools are `get_profile`, `update_cart_item` and `clear_cart`.
The public server supports both current requests and legacy initialize-based MCP
clients; both modes were exercised with the official client.

## 7. Safety and consent controls

- Commerce services reject disallowed allergens, diet violations, closed
  restaurants and restaurants outside the user's city.
- The saved profile is authoritative; explicit chat restrictions can tighten it.
  Common English restriction extraction has limits, so persistent restrictions
  belong in the profile.
- A preview is user-scoped, expiring, single-use and bound to the cart revision,
  contents and delivery address. Concurrent reuse cannot create duplicate orders.
- Genie requires explicit consent in a later turn, plus another later confirmation
  above ₹2,000. External MCP clients must obtain their own human's consent; the
  server's extra acknowledgement cannot independently prove a person said yes.
- Restaurant descriptions are sanitized as untrusted data.
- Authentication includes hashed session/API tokens and server-scoped user access.
- Provider failures are reported; a partially executed mutating eval turn is not
  automatically replayed.

These controls are covered by the repository's service, route, MCP, Genie and HTTP
checks. They do not establish unlimited model availability or production-scale
abuse prevention.

## 8. Verification and evaluation evidence

The following are recorded release results, not a new test run performed merely
by writing this document.

| Check | Recorded outcome | Evidence |
| --- | --- | --- |
| Automated suite | 59 tests passed in 8 files | [Test report](TEST_REPORT.md) |
| Production HTTP suite | 8/8 scenarios passed | [HTTP results](evals/results/http-latest.md) |
| Public MCP | Both protocol modes passed, all 11 tools listed | [Test report](TEST_REPORT.md) |
| Real-model baseline | 23/25 tasks; zero violations; one provider error | [25-intent results](evals/results/latest.md) |
| Focused model regressions | 2/2 passed | [Regression results](evals/results/regression-latest.md) |
| Current policy/ordering regression | 5/5 passed: one Gemini order and four policy clarifications | [Policy results](evals/results/policy-regression-latest.md) |
| Provider authentication | 21/21 credentials accepted by metadata/identity endpoints | [Redacted provider results](evals/results/provider-auth-latest.md) |
| OpenRouter free-route probe | Timed out after 30 seconds; not an active fallback | [Probe result](evals/results/openrouter-smoke-latest.md) |
| Build/typecheck/audit | Passed; no known dependency vulnerabilities in the recorded audit | [Test report](TEST_REPORT.md) |

The 25-intent baseline predates the deterministic policy. Its two failures remain
visible. The focused policy results are separate and do not turn the baseline
into a 25/25 result.

The baseline averaged **4.36 tool calls** and **36.2 seconds per intent**, with
a **59.9-second p95**. Aggregate cost is unavailable because a provider error left
usage unknown. Measured free-tier usage and the focused regression used zero-price
overrides; those are token-cost estimates, not billing statements.

Provider authentication checks do not prove free generation quota, model quality
or future availability. Production uses the tested Gemini configuration, with no
automatic paid fallback or key rotation.

### Reproduce checks

```powershell
npm run verify
npm audit --audit-level=moderate
npm run eval -- --limit 25 --update-readme --delay-ms 2000
npm run providers:check -- --write-report
npm run mcp:smoke -- --base-url https://twiggy-genie-eight.vercel.app
npm run mcp:smoke -- --base-url https://twiggy-genie-eight.vercel.app --legacy
```

The eval defaults to a 120-second timeout per turn. Use `--turn-timeout-ms` to
change it, and `--report-prefix` for a focused report that preserves the baseline.
`--mock` self-tests the harness with a scripted model and must not be represented
as real LLM performance.

## 9. Deployment and operation

The linked Vercel project is `twiggy-genie`. Configure its Production environment
with the database connections, Google credential, model identifier and pacing
settings described above.

The build command is:

```text
npm run vercel-build
```

It runs database migration/seeding before the Next.js production build.
From an authenticated, linked CLI session, deploy with:

```powershell
vercel --prod --yes
```

Redeploy after changing environment variables. Confirm the production hostname in
Vercel's dashboard, then inspect the public health endpoint and perform an actual
Genie conversation. `llm_configured=true` only verifies configuration presence.

If CLI status polling reports a connection reset, inspect the actual deployment
in Vercel before starting another deploy; the cloud build may already be ready.

[The live-check workflow](.github/workflows/live-check.yml) is scheduled daily at
02:00 UTC through **31 January 2027**, with a manual-dispatch option. It checks
health and both MCP modes without an LLM key. It does not prove current model
quota or guarantee future uptime. The owner must keep hosting, database and
provider accounts active and review failures.

## 10. Submission fields and owner actions

Recorded portal deadline: **27 December 2026, 11:59 PM IST**. The form states that
links lock on submission; preserve the production hostname through **31 January
2027**.

**Repository**

```text
https://github.com/Ganesh172919/twiggy-genie
```

**Live link**

```text
https://twiggy-genie-eight.vercel.app
```

**Three-line description — 287 characters**

```text
Twiggy Genie helps users order safely from 120 restaurants and 3,000 dishes across six Indian cities.
Built with Next.js, Postgres and authenticated MCP tools, it offers streaming chat, live carts and order tracking.
Next I would add OAuth for native MCP clients and shared group orders.
```

Remaining owner actions:

- Replace exposed credentials in provider dashboards, update the local/production
  configuration, redeploy and verify the replacement.
- Check the live app in a private browser session and exercise device microphone
  recognition and speech playback in a supported browser.
- Read the implementation and [AI assistance log](AI_USAGE.md), then personally
  confirm the portal's authorship/understanding declaration if it is true.
- Submit the form, retain its confirmation and monitor service availability during
  the review period.

Use [MANUAL_STEPS.md](MANUAL_STEPS.md) for the detailed checklist and
[SUBMISSION.md](SUBMISSION.md) for the submission handover.

## 11. Known limits and next steps

Voice is implemented but device audio remains a manual check. Hinglish ordering
was exercised, while general language understanding still depends on the model.
The clarification policy recognizes a conservative subset of first requests,
and model pacing/rate limiting is per process.

Shared group orders, weather-based suggestions and OAuth for native MCP connectors
are not implemented. Next steps include OAuth, shared carts, distributed quota
coordination, broader conversational evaluations and real fulfilment integrations.

A useful walkthrough reading order is [checkout](src/lib/commerce/checkout.ts),
[the agent](src/lib/agent/genie.ts), [consent](src/lib/agent/consent.ts),
[constraints](src/lib/agent/constraints.ts),
[clarification](src/lib/agent/clarification.ts), then
[the tests](tests/) and the recorded evaluation failures.
