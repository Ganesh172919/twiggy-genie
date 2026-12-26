# Submission

Do not submit the contest form until the live checks and real-agent evals below
are complete: the brief says links lock on submission.

Your exact account setup and final submission checklist is in [MANUAL_STEPS.md](MANUAL_STEPS.md).

## What you built (3 lines, under 600 characters)

Twiggy Genie helps users order safely from 120 restaurants and 3,000 dishes across six Indian cities.
Built with Next.js, Postgres and authenticated MCP tools, it offers streaming chat, live carts and order tracking.
Next I would add OAuth for native MCP clients and shared group orders.

## Verification status (24 Dec 2026, version 1.1)

- Local implementation: signup/login, profiles, commerce API, MCP, Genie integration, simulator and UI implemented.
- Local checks: 53 tests, TypeScript and production build passed; 8/8 production HTTP scenarios passed, including modern/legacy MCP, token revocation, two-stage checkout, SSE and the delivered/cancelled lifecycle.
- Browser checks: direct restaurant browsing, cart edits, ₹2,401 two-stage checkout, live tracking, cancellation, order history and mobile layout passed on localhost. Details: `TEST_REPORT.md`.
- Secrets: common-pattern scan of tracked source and reachable history passed; `.env*` is ignored except `.env.example`.
- LLM key: pending local configuration. Real-agent evals have not been run; mock results are explicitly labelled.
- Production: Vercel project `twiggy-genie` linked. Neon provisioning requires the account owner's marketplace terms acceptance.
- Public GitHub repository: https://github.com/Ganesh172919/twiggy-genie (created 21 Dec 2026).
- Production URL: pending database setup and deployment verification.

## Before submitting

1. Add an LLM key to `.env.local`. Confirm the model/provider matches `GENIE_MODEL`.
2. Finish Neon setup or supply `DATABASE_URL`, then migrate/seed and deploy.
3. Run `npm run eval -- --limit 25 --update-readme` (or all 40) and review failures, constraint violations, latency, tools and estimated cost.
4. Run both `npm run mcp:smoke -- --base-url <live-url>` and the same command with `--legacy`.
5. In an incognito window, sign up or start a guest session, place a safe order after its preview, edit quantities, confirm an order above ₹2,000 twice, track it and cancel an eligible order.
6. Keep the deployment, database and LLM provider funded and active through **31 Jan 2027**. Check provider quotas during that period.
7. Preserve genuine commit history. The earlier checklist mentioned five commit days, while the latest pasted form does not list that condition; verify the official rule if applicable. Do not backdate commits.
8. Read the implementation and AI usage log before making the authorship/understanding declaration yourself.

## Interview reading path

Read `src/lib/commerce/checkout.ts`, then `src/lib/agent/genie.ts` and
`src/lib/agent/consent.ts`. Explain cart fingerprints, expiration, single-use
confirmation IDs, the second confirmation above ₹2,000 and why the LLM cannot
enforce those rules alone. Then read the tests and one actual eval failure.
