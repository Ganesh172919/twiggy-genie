Model `google:gemini-3.5-flash-lite` · 5 intents · run 2026-12-26 02:43 UTC

| Metric | Value |
| --- | --- |
| Task success | 5/5 (100%) |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per intent | 0.8 |
| place_order calls stopped by Genie's consent gate | 0 |
| Avg turns per intent | 1.4 |
| Latency per intent (avg / p50 / p95) | 8.5s / 2.1s / 34.1s |
| Tokens (input / output) | 31,773 / 447 |
| Cost (total / per intent) | $0.0000 / $0.0000 |
| Runs that errored | 0 |
| Intents using the deterministic first-turn clarification policy | 4 |

| # | City | Request | Result | Checks failed / violations | Tools | Time |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Bengaluru | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | pass | - | 4 | 34.1s |
| 4 | Delhi | something nice | pass | - | 0 | 2.1s |
| 11 | Pune | make it two | pass | - | 0 | 2.1s |
| 18 | Chennai | make it two | pass | - | 0 | 2.1s |
| 25 | Bengaluru | make it two | pass | - | 0 | 2.1s |
