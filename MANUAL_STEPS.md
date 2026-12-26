# Your final manual steps

Updated **26 Dec 2026 (IST)**. Submit by **Sunday, 27 Dec 2026, 11:59 PM IST**.
The form locks links on submission. Keep this hostname and the service active
through **31 Jan 2027**.

## Already completed

- Public repository: [Ganesh172919/twiggy-genie](https://github.com/Ganesh172919/twiggy-genie),
  created **21 Dec 2026, 7:39:54 PM IST**, after the brief unlocked.
- Live app: [twiggy-genie-eight.vercel.app](https://twiggy-genie-eight.vercel.app).
- Free Neon database provisioned, migrated and seeded with 120 restaurants / 3,000 dishes.
- Gemini 3.5 Flash Lite configured securely in Vercel and ignored local environment files.
- All 21 supplied API keys checked against protected provider metadata/identity
  endpoints. See the redacted [credential report](evals/results/provider-auth-latest.md).
  This is authentication evidence, not free inference quota verification. The
  OpenRouter free-route ordering probe timed out and was not enabled as a fallback.
- Required `POST /api/eval/token`, `/mcp` and all eight required tool names preserved.
- Both official MCP client protocol modes tested against the public deployment.
- Guest ordering, safe menu, preview, placement, tracking and cancellation checked
  in the in-app browser on the public deployment.
- Production signup/login/logout and profile persistence verified in the browser.
- Real Gemini evals completed: 23/25 tasks, zero violations; both focused
  regressions passed. Live Hinglish ordering, quantity edits, a milder swap,
  new previews, explicit confirmation, in-chat tracking and cancellation passed.
- Automated checks, reports, README, architecture diagram, data model, trade-offs,
  test-login instructions, environment template and AI usage log included.
- See [TEST_REPORT.md](TEST_REPORT.md) and [real eval results](evals/results/latest.md)
  for measured results and limitations.

## 1. Replace the credentials exposed in chat

The provided keys were used only in ignored local environment files and hosting
settings. They were not added to the repository or documentation. Because they
were pasted in chat, replace them in your provider dashboards:

- [ ] Create a replacement Google key in [Google AI Studio](https://aistudio.google.com/apikey).
- [ ] Update `GOOGLE_GENERATIVE_AI_API_KEY` in Vercel project **twiggy-genie**,
  **Production**, and in your local `.env.local`. If `GEMINI_API_KEY` is also
  present locally, replace that alias too.
- [ ] Keep `GENIE_MODEL=google:gemini-3.5-flash-lite` and
  `GENIE_MIN_MODEL_INTERVAL_MS=5000`.
- [ ] Redeploy after changing production environment variables, then complete one
  actual Genie turn to verify the replacement.
- [ ] Revoke the old Google key and the other exposed provider keys in their
  respective dashboards. Unused extra providers are not deployed as fallbacks.
- [ ] Remove or update the ignored `.data/provider-keys.json` inventory after rotation.

Do not paste replacement keys in chat, this file, Git or screenshots. Keep your
populated `.env.local`; do not copy the example over it.

## 2. Perform your final private-browser and voice check

Open [the live app](https://twiggy-genie-eight.vercel.app) in an incognito/private
window with no Vercel login. Anonymous HTTP access and a fresh in-app browser
session were checked; a separate incognito window remains your final check.

- [ ] Start as a guest. For password login, sign up with a disposable email and
  a password of at least eight characters, log out and log in again.
- [ ] Save your city, address, diet, allergens and budget; refresh to check persistence.
- [ ] Ask Genie: `Something spicy under ₹300, within 30 minutes, no peanuts; I am vegetarian.`
- [ ] Inspect tool calls, cart and preview. Confirm that placement waits for your yes.
- [ ] Try `make it two`, a less-spicy swap and `something nice`.
- [ ] Check a high-value cart: Bengaluru → Chaat Hub 1 → Mysore Masala Dosa,
  ₹343 × 7 = ₹2,401. Placement needs two separate confirmations.
- [ ] Check order history, tracking and cancellation before out-for-delivery.
- [ ] Try `Kuch teekha chahiye, ₹300 ke andar`.
- [ ] In a browser supporting Web Speech, allow the microphone and test voice input
  and **Speak replies**. Device microphone/audio were not exercised by automation.

Free-tier model responses can take tens of seconds because a turn makes several
paced model calls. Quota errors display a retry message. The MCP and Browse
ordering paths do not require an LLM request.

## 3. Read the code before making the declaration

- [ ] Read [ARCHITECTURE.md](ARCHITECTURE.md) and [AI_USAGE.md](AI_USAGE.md).
- [ ] Explain `src/lib/commerce/checkout.ts`: user scope, cart revision and
  fingerprint, expiry, single use and the second confirmation above ₹2,000.
- [ ] Explain `src/lib/agent/genie.ts`, `consent.ts`, `constraints.ts` and
  `pacing.ts`: MCP, turn-based consent, restrictions and free-tier limits.
- [ ] Explain `src/lib/agent/clarification.ts`: why a conservative first-turn
  policy asks one question without a model request, its boundaries, and why evals
  label that policy separately from actual LLM generation.
- [ ] Read a real eval failure and its limitation or fix.
- [ ] Tick the authorship/understanding declaration only when it is true for you.
  AI assistance is disclosed; no agent can make a personal understanding declaration for you.

The latest supplied official form requires a public repo created after unlock.
It does not list a five-commit-day requirement. Preserve the genuine history.

## 4. Copy these exact submission fields

Official sign-in: [India AI Open](https://indiaaiopen.acciojob.com/auth/?redirectTo=%2Faiopen%2Fabout).
The portal uses your registered mobile number and OTP. Your session is now signed
in, and all three submission fields have been filled and validated (287/600
characters). The personal declaration remains unchecked pending your confirmation.
No competition submission has been sent.

**GitHub repository**

```text
https://github.com/Ganesh172919/twiggy-genie
```

**Live link**

```text
https://twiggy-genie-eight.vercel.app
```

**What you built — 3 lines, 287 characters**

```text
Twiggy Genie helps users order safely from 120 restaurants and 3,000 dishes across six Indian cities.
Built with Next.js, Postgres and authenticated MCP tools, it offers streaming chat, live carts and order tracking.
Next I would add OAuth for native MCP clients and shared group orders.
```

- [ ] Check both links, review the real numbers in README, make the declaration
  yourself and submit before **27 Dec 2026, 11:59 PM IST**.
- [ ] Save the confirmation. The competition form has not been submitted for you.

## 5. Keep the solution available through 31 Jan 2027

- [ ] Keep Vercel, Neon and Google provider accounts active, with sufficient free quota.
- [ ] Review GitHub Actions failures. **Check public deployment** tests health and
  both MCP modes daily through 31 Jan; it does not spend LLM quota or prove model availability.
- [ ] Keep `EVAL_TOKEN_ENABLED=true` for automated reviewers.
- [ ] Periodically open the live app and complete a real Genie turn. Also check
  [health](https://twiggy-genie-eight.vercel.app/api/health); configuration presence
  alone does not prove model availability.
- [ ] Keep the repo public, endpoint/tool names stable and the submitted hostname unchanged.

No free service can guarantee future quota or uptime. Account monitoring remains
the owner's responsibility. No paid fallback is enabled.

## Reproduce the release checks

The local app is running at [127.0.0.1:3000](http://127.0.0.1:3000). Its current
configuration comes from `.env.local`. If that process or the computer stops,
run `npm run dev` from the project directory. Use the public Vercel URL, not this
local address, in the competition form.

Run from the `twiggy-genie` project directory using Node 24:

```powershell
npm ci
npm run verify
npm audit --audit-level=moderate
npm run eval -- --limit 25 --update-readme --delay-ms 2000
npm run mcp:smoke -- --base-url https://twiggy-genie-eight.vercel.app
npm run mcp:smoke -- --base-url https://twiggy-genie-eight.vercel.app --legacy
```

The real eval uses an isolated in-memory database unless `--use-database` is
explicitly supplied. Its $0 estimate uses both `GENIE_PRICE_INPUT_PER_M=0` and
`GENIE_PRICE_OUTPUT_PER_M=0` for a confirmed free-tier account. Those overrides
describe token cost; they are not a billing statement.

The application is a commerce simulator from the brief. Actual food purchasing,
restaurant fulfilment, payment capture and courier dispatch require real partner
integrations. Those services must not be represented as active in your walkthrough.
