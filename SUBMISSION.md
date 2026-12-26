# Submission

Copy these fields after completing [MANUAL_STEPS.md](MANUAL_STEPS.md).
The competition form has not been submitted and its personal declaration remains yours.

## GitHub repository

https://github.com/Ganesh172919/twiggy-genie

Public; created **21 Dec 2026, 7:39:54 PM IST**, after the brief unlocked.

## Live solution

https://twiggy-genie-eight.vercel.app

Public Vercel deployment, Node 24, free Neon Postgres in Singapore,
Google `gemini-3.5-flash-lite` on the free tier. The same hostname is the submitted
MCP base: `https://twiggy-genie-eight.vercel.app/mcp`.

## What you built — exactly 3 lines, under 600 characters

```text
Twiggy Genie helps users order safely from 120 restaurants and 3,000 dishes across six Indian cities.
Built with Next.js, Postgres and authenticated MCP tools, it offers streaming chat, live carts and order tracking.
Next I would add OAuth for native MCP clients and shared group orders.
```

## Verification status — 26 Dec 2026, version 1.2.1

- 59 automated tests in eight files; typecheck and production build passed.
- 8/8 actual production HTTP regression scenarios; zero known dependency
  vulnerabilities. Common secret patterns found none in source/reachable history.
- Real Neon migration/seed: 120 restaurants, 3,000 dishes.
- Official MCP client passed all 11 tools in both current and legacy protocol modes
  against the public URL. The eight required tool names and eval-token endpoint
  are unchanged.
- Browser checks on production: guest ordering, diet/allergy menu filtering, cart,
  preview, placement, tracking, cancellation, profile persistence, signup, logout
  and password login. Real Gemini chat also passed a Hinglish request, quantity
  edit and less-spicy swap, fresh previews, later confirmation and tracking/cancel.
  High-value checkout and phone layout also checked locally.
- Real model measurements: 23/25 tasks passed, 0 constraint violations and one
  temporary provider error. Both focused regressions passed. See
  [eval report](evals/results/latest.md), [regressions](evals/results/regression-latest.md)
  and README.
- Version 1.2.1 adds a disclosed first-turn clarification policy. Its focused
  regression passed 5/5 (one real Gemini order, four policy clarifications),
  separately from the original 25-intent baseline.
  Failures remain visible; mock results are separate.
- Detailed coverage and limits: [TEST_REPORT.md](TEST_REPORT.md).
- All 21 supplied provider keys passed read-only authentication checks. The
  OpenRouter free-route generation probe timed out and is not an active fallback.
  Gemini remains the tested production model. Real food fulfilment/payment remain
  simulated as required by the brief.

## Before submitting and throughout review

1. Replace the API keys exposed in chat, update the Google key in production and
   locally, redeploy, verify it, then revoke the old keys.
2. Perform the final incognito and device microphone/audio checks.
3. Review the code, architecture, real eval failures and AI assistance log before
   making the personal understanding declaration.
4. Submit by **27 Dec 2026, 11:59 PM IST**; links lock on submission.
5. Keep the repository public, this hostname stable, `EVAL_TOKEN_ENABLED=true`,
   and the hosting/database/provider accounts active through **31 Jan 2027**.

The Google pacer is per process; serverless instances still share the provider's
project quota. No paid fallback or automatic key rotation is enabled. Future free
quota and availability require owner monitoring.

## Interview reading path

Read `src/lib/commerce/checkout.ts`, then `src/lib/agent/genie.ts`,
`consent.ts`, `constraints.ts` and `pacing.ts`. Explain the cart revision and
fingerprint, preview expiry, single-use IDs, per-user scoping, later-turn explicit
consent and the second confirmation above ₹2,000. Review the clarification failure
and why provider errors must be counted rather than hidden.
