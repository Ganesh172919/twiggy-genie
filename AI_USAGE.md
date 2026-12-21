# AI assistance log

This project uses AI assistance. The submitter should read the implementation,
reproduce the checks and explain the design before making an authorship declaration.

| Date (IST) | Assistance | Human review to perform |
| --- | --- | --- |
| 21 Dec 2026 | The starting repository already contained the commerce services, MCP server, Genie agent, UI and tests. Its README described prior AI assistance; that earlier session is not reproduced here. | Review the original commits and understand each module. |
| 21 Dec 2026 | Codex reviewed the provided competition brief, ran the baseline checks, tightened explicit-consent detection, added Hindi consent phrases and rejection cases, extended CSRF protection to chat, loaded local env files for scripts, added CI and a secret-pattern scan, and prepared deployment and submission documentation. | Re-run tests; inspect consent, checkout and user isolation; verify the deployment and eval report. |

Genie itself calls the configured LLM through AI SDK. Its live tool calls are visible
in chat. Evaluation reports identify the actual model; scripted harness tests are
labelled mock and must not be presented as real LLM results.

Secrets belong in `.env.local` and the hosting provider's environment settings.
Never add API keys or database credentials to this log.
