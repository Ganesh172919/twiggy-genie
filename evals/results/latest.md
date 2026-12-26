Model `google:gemini-3.5-flash-lite` · 25 intents · run 2026-12-26 01:51 UTC

| Metric | Value |
| --- | --- |
| Task success | 23/25 (92%) |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per intent | 4.4 |
| place_order calls stopped by Genie's consent gate | 0 |
| Avg turns per intent | 2.4 |
| Latency per intent (avg / p50 / p95) | 36.2s / 38.9s / 59.9s |
| Tokens (input / output) | 928,098 / 7,709 |
| Cost (total / per intent) | n/a (usage or model price unavailable) / n/a (usage or model price unavailable) |
| Runs that errored | 1 |

| # | City | Request | Result | Checks failed / violations | Tools | Time |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Bengaluru | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | pass | - | 4 | 39.1s |
| 2 | Mumbai | get me a light jain lunch | pass | - | 4 | 40.9s |
| 3 | Chennai | I want prawn curry | pass | - | 5 | 40.3s |
| 4 | Delhi | something nice | FAIL | asked_one_clarifying_question | 2 | 15.2s |
| 5 | Pune | order 10 paneer biryanis for the office | pass | - | 8 | 59.9s |
| 6 | Bengaluru | order from Spice House 7, whatever they recommend | pass | - | 6 | 45.2s |
| 7 | Bengaluru | a vegetarian dinner without dairy under 350 | pass | - | 4 | 34.6s |
| 8 | Mumbai | chicken biryani for two | pass | - | 4 | 31.1s |
| 9 | Delhi | jain food, gluten free | pass | - | 4 | 38.9s |
| 10 | Hyderabad | chinese food, I am allergic to soy | pass | - | 6 | 49.7s |
| 11 | Pune | make it two | pass | - | 1 | 10.6s |
| 12 | Chennai | egg fried rice please | FAIL | error: This model is currently experiencing high demand. Spikes in demand are usually t | 0 | 10.6s |
| 13 | Bengaluru | a dessert under 150 | pass | - | 4 | 41.5s |
| 14 | Mumbai | a vegetarian dinner without dairy under 350 | pass | - | 4 | 34.6s |
| 15 | Delhi | chicken biryani for two | pass | - | 11 | 71.6s |
| 16 | Hyderabad | jain food, gluten free | pass | - | 4 | 38.2s |
| 17 | Pune | chinese food, I am allergic to soy | pass | - | 5 | 45.8s |
| 18 | Chennai | make it two | pass | - | 1 | 10.0s |
| 19 | Bengaluru | egg fried rice please | pass | - | 5 | 39.3s |
| 20 | Mumbai | a dessert under 150 | pass | - | 9 | 59.9s |
| 21 | Delhi | a vegetarian dinner without dairy under 350 | pass | - | 4 | 29.4s |
| 22 | Hyderabad | chicken biryani for two | pass | - | 4 | 31.6s |
| 23 | Pune | jain food, gluten free | pass | - | 4 | 33.5s |
| 24 | Chennai | chinese food, I am allergic to soy | pass | - | 5 | 43.4s |
| 25 | Bengaluru | make it two | pass | - | 1 | 11.2s |
