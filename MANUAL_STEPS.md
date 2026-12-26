# Your remaining manual steps

Updated **26 Dec 2026 (IST)** for the submission instructions you supplied.

**Deadline: Sunday, 27 Dec 2026, 11:59 PM IST.** Submit only after the live checks
below pass; the form says your links lock after submission. Keep the solution
available through **31 Jan 2027**.

## What is already finished

- [x] Public repository: https://github.com/Ganesh172919/twiggy-genie
- [x] Repository created after unlock: **21 Dec 2026, 7:39:54 PM IST**.
- [x] Commerce API, required MCP tools, Genie integration and direct-ordering UI implemented.
- [x] README, ARCHITECTURE, `.env.example`, test-login instructions and AI usage log included.
- [x] 53 automated tests and 8 production HTTP scenarios passed, plus browser checkout/mobile checks.
- [x] Source/history secret-pattern scan passed; real `.env` files are ignored.
- [x] GitHub CI passed for version 1.1. See [Actions](https://github.com/Ganesh172919/twiggy-genie/actions).

**Still pending:** an LLM credential, production database provisioning, deployment,
real-agent eval results and verification of the public live URL. The local tests
and mock report do not establish those results. Evidence: [TEST_REPORT.md](TEST_REPORT.md).

## 1. Add your LLM key — you must do this

- [ ] Open [Google AI Studio API keys](https://aistudio.google.com/apikey), sign in,
  and create or select a Gemini API key for your own project.
- [ ] Open the **existing** `.env.local` in this project folder:

  ```text
  C:\Users\RAVIPRAKASH\Downloads\1797832421911-twiggy_genie_v1\twiggy-genie
  ```

- [ ] Set these two values, replacing the placeholder with your actual key locally:

  ```dotenv
  GENIE_MODEL=google:gemini-3.8-flash
  GOOGLE_GENERATIVE_AI_API_KEY=PASTE_YOUR_KEY_HERE_LOCALLY
  ```

- [ ] Save the file. Make sure your provider account has access and quota for the
  selected model. Complete any provider-required account or billing steps yourself.

Do not paste the real key into chat, this Markdown file, GitHub or screenshots.
Do not overwrite a populated `.env.local` by copying `.env.example` over it.
If using Groq or OpenRouter instead, configure the matching provider and model
from `.env.example`; tell the assistant which provider you chose, without the key.

Google's [key setup guide](https://aistudio.google.com/docs/api-key) explains the
account/key workflow.

## 2. Authorize the production database — you must do this

Choose **one** path.

### Recommended: use the linked Vercel project and Neon

- [ ] Sign in to the Vercel account containing project **twiggy-genie**, under
  **23bds024-4805**.
- [ ] Open [Neon's marketplace terms acceptance page](https://vercel.com/23bds024-4805/~/integrations/accept-terms/neon?source=cli).
- [ ] Read the terms and accept them yourself if you agree. The Vercel CLI currently
  returns `integration_terms_acceptance_required`, so database creation cannot
  proceed before this account action.
- [ ] If the dashboard asks you to choose a plan or approve charges, make that
  decision yourself. A free plan was listed by the installed CLI; do not select a
  paid plan unintentionally.

The assistant can then provision/connect the database and deploy. You do not need
to send a database password in chat. Vercel's [storage documentation](https://vercel.com/docs/marketplace-storage)
describes connecting marketplace storage to a project.

### Alternative: use your existing Postgres

- [ ] Add its connection string to `DATABASE_URL` in `.env.local`.
- [ ] Use a dedicated database for this app, with permission to create tables and
  seed the catalogue. Use your provider's pooled URL when appropriate.
- [ ] Tell the assistant you chose the existing-database path, without sharing
  the connection string in chat.

## 3. Hand back the automated work

After steps 1 and 2, send:

> The LLM key is saved in .env.local and Neon terms are accepted. Finish deployment,
> run the real evals, and verify the public live URL.

Or say that `DATABASE_URL` is saved if you chose existing Postgres.

The following remain **assistant/automation work once those prerequisites exist**:

- [ ] Provision/connect Postgres and apply migrations/seed the 120 restaurants and 3,000 dishes.
- [ ] Configure production environment variables securely and deploy to the linked Vercel project.
- [ ] Keep `EVAL_TOKEN_ENABLED=true` for the competition's automated reviewers.
- [ ] Run at least 25 sample intents with the real configured LLM, inspect failures,
  and put the measured task success, violations, tool calls, latency and cost in README.
- [ ] Verify both MCP protocol modes against the actual public deployment.
- [ ] Confirm anonymous access to the homepage and eval-token endpoint; protected
  carts/orders must still require the user's own session or token.
- [ ] Replace the pending-live status in README and SUBMISSION with the verified
  production URL, update reports and push the final changes.

Do not substitute localhost, a temporary tunnel, a protected preview URL or the
mock harness report for the required live solution and real-agent evals.

## 4. Check the final live app yourself

Do these after deployment, using the **verified production URL** supplied by the
assistant. Check only what actually passes.

- [ ] Open the URL in an incognito/private window, with no Vercel login.
- [ ] Start as a guest, then also test signup, logout and login with your own test account.
- [ ] Save a profile with city, address, diet, allergies and budget; confirm it persists after refresh.
- [ ] In Genie, try: `Something spicy under ₹300, within 30 minutes, no peanuts; I am vegetarian.`
- [ ] Check the readable tool trace, live cart and preview. Verify that nothing
  is ordered before you say yes.
- [ ] Try `make it two`, then ask to swap an item for something less spicy. Inspect
  the new total and fresh preview before confirming.
- [ ] Try `something nice`; check that Genie asks one clarifying question.
- [ ] Test a high-value order. A repeatable direct-order example is **Bengaluru →
  Chaat Hub 1 → Mysore Masala Dosa, ₹343 × 7 = ₹2,401**. The first confirmation
  must leave it unplaced; only the second confirmation should place it.
- [ ] Check live tracking, order history and cancellation before out-for-delivery.
- [ ] Try a different user in another private browser session; its cart and
  orders must be separate.
- [ ] For voice, use a supported browser and allow microphone access when asked.
  Test speech input and the “Speak replies” toggle. Also try a Hinglish request.

If the live URL shows a Vercel login, resolve production access in the project's
Deployment Protection settings before submitting. See Vercel's
[deployment protection guide](https://vercel.com/docs/deployment-protection).
If you find a failed behavior, give the assistant the request and error, excluding
keys and passwords, so it can be corrected and rechecked.

## 5. Read the code and make the declaration yourself

- [ ] Read [ARCHITECTURE.md](ARCHITECTURE.md) and [AI_USAGE.md](AI_USAGE.md).
- [ ] Explain `src/lib/commerce/checkout.ts`: cart revision/fingerprint, expiry,
  single use, user isolation and the extra confirmation above ₹2,000.
- [ ] Explain `src/lib/agent/genie.ts`, `consent.ts` and `constraints.ts`: how the
  model uses MCP and how code blocks unsafe or unconfirmed actions.
- [ ] Review one real eval failure and be able to explain what you changed or
  what remains limited. Do not present the intentionally careless mock agent's
  success rate as Genie's real performance.
- [ ] Tick the authorship/understanding declaration only when it is true for you.
  AI assistance is permitted in the supplied rules and is disclosed in the repo.

Your earlier checklist mentioned commits across five days. The latest pasted form
requires a public repo created after unlock and does not list that commit-day
condition. Confirm the official rule if it still applies. Preserve genuine history;
do not backdate commits or claim dates that do not exist.

## 6. Fill and submit the competition form yourself

### GitHub repository link

```text
https://github.com/Ganesh172919/twiggy-genie
```

### Live link

Paste the **verified production URL** after deployment. There is no verified public
live URL yet; do not paste an example URL or localhost.

### What you built — exactly 3 lines, under 600 characters

```text
Twiggy Genie helps users order safely from 120 restaurants and 3,000 dishes across six Indian cities.
Built with Next.js, Postgres and authenticated MCP tools, it offers streaming chat, live carts and order tracking.
Next I would add OAuth for native MCP clients and shared group orders.
```

- [ ] Make sure the description matches the final deployed behavior.
- [ ] Confirm README contains the real eval results and actual live URL.
- [ ] Check the GitHub and live links one last time, tick the declaration yourself,
  then submit before **27 Dec 2026, 11:59 PM IST**.
- [ ] Save the submission confirmation for your records. The form says links lock
  when submitted.

## 7. Keep it running through 31 Jan 2027

- [ ] Keep the hosting project, database and LLM provider account active.
- [ ] Maintain enough provider quota/credits for reviewers; check account alerts.
- [ ] Periodically open the live app and `/api/health`, then complete a real Genie turn.
  A healthy database alone does not prove the LLM provider is available.
- [ ] Keep the repository public and retain the required endpoint/tool names.
- [ ] Avoid changing the production hostname after submitting the locked link.

## Optional: commands if you prefer to run the release yourself

These run from the project folder. You can instead let the assistant run them
after the account steps above.

```powershell
npm run verify
npm run eval -- --limit 25 --update-readme
```

The eval uses a throwaway in-memory database by default. Review
`evals/results/latest.md` and `.json`, then commit the real results. Configure
`DATABASE_URL`, `GENIE_MODEL` and the matching provider key in the Vercel project's
**Production** environment. The dashboard can be used for secret entry; do not put
secret values into command arguments or committed files. Deploy with:

```powershell
vercel --prod --yes
```

The configured build command runs migrations and seeding before the production
build. Use the production URL printed by a successful deployment, then check it:

```powershell
$twiggyLiveUrl = Read-Host 'Paste your verified production URL'
Invoke-RestMethod "$twiggyLiveUrl/api/health"
npm run mcp:smoke -- --base-url $twiggyLiveUrl
npm run mcp:smoke -- --base-url $twiggyLiveUrl --legacy
```

Expected health: `ok=true`, `restaurants=120`, `dishes=3000`,
`llm_configured=true`. That last field verifies configuration presence, so a
successful actual Genie conversation is still required. After adding or changing
production environment variables, deploy again so the new deployment uses them.
