# AI assistance log

This project uses AI assistance. The submitter should read the implementation,
reproduce the checks and explain the design before making an authorship declaration.

| Date (IST) | Assistance | Human review to perform |
| --- | --- | --- |
| 21 Dec 2026 | The starting repository already contained the commerce services, MCP server, Genie agent, UI and tests. Its README described prior AI assistance; that earlier session is not reproduced here. | Review the original commits and understand each module. |
| 21 Dec 2026 | Codex reviewed the provided competition brief, ran the baseline checks, tightened explicit-consent detection, added Hindi consent phrases and rejection cases, extended CSRF protection to chat, loaded local env files for scripts, added CI and a secret-pattern scan, and prepared deployment and submission documentation. | Re-run tests; inspect consent, checkout and user isolation; verify the deployment and eval report. |
| 24 Dec 2026 | Codex upgraded to 1.1: added direct restaurant browsing/checkout and mobile cart access, patched stale preview reuse, enforced explicit chat-only diet/allergy restrictions, improved HTTP/form/stream handling, updated compatible dependencies, and added production HTTP regressions. Ran automated and browser checks and documented the unverified live LLM/voice/deployment paths. | Review the added UI, cart revision binding, safety parser limits, tests and dependency override; reproduce `npm run verify`. |
| 26 Dec 2026 | Codex checked the newly supplied submission form against the repository, confirmed the existing CI result and missing production credentials, wrote MANUAL_STEPS.md, and aligned the three-line description with the form's what/how/next request. | Complete the personal account steps, review real evals and the live deployment, and make the final submission declaration yourself. |

On 26 Dec 2026, Codex also configured the supplied Gemini credential securely,
verified Gemini 3.5 Flash Lite and its free-tier tool-calling support, provisioned
the free Neon integration after the owner accepted its terms, migrated/seeded the
database and deployed to Vercel. It ran public MCP checks in both protocol modes,
tested guest checkout in the in-app browser, added free-tier request pacing and
stream-error accounting, refined the clarification prompt after a real failure,
and prepared measured eval reports. Credentials were kept in ignored environment
files and hosting settings. No competition declaration or form was submitted.
The full real run passed 23/25 with zero constraint violations; two focused
regressions passed after the refinement. Production chat was checked with a
Hinglish request, quantity change, less-spicy swap, later explicit confirmation,
tracking and cancellation. A daily public health/MCP workflow was added through
31 Jan 2027 and passed a manual dispatch without using an LLM key.
The owner must replace exposed keys, review the code/results and perform the
remaining personal checks in MANUAL_STEPS.md.

Genie itself calls the configured LLM through AI SDK. Its live tool calls are visible
in chat. Evaluation reports identify the actual model; scripted harness tests are
labelled mock and must not be presented as real LLM results.

Secrets belong in `.env.local` and the hosting provider's environment settings.
Never add API keys or database credentials to this log.
