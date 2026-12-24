Model `mock:greedy-agent` · 40 intents · run 2026-12-24 12:40 UTC

| Metric | Value |
| --- | --- |
| Task success | 17/40 (43%) |
| Constraint violations | 0 (in 0 intents) |
| Avg tool calls per intent | 5.2 |
| place_order calls stopped by Genie's consent gate | 0 |
| Avg turns per intent | 2.2 |
| Latency per intent (avg / p50 / p95) | 0.3s / 0.2s / 0.8s |
| Tokens (input / output) | 0 / 0 |
| Cost (total / per intent) | n/a (no price for this model) / n/a (no price for this model) |
| Runs that errored | 0 |

| # | City | Request | Result | Checks failed / violations | Tools | Time |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Bengaluru | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | FAIL | previewed_then_ordered_after_yes; completed_order | 15 | 1.5s |
| 2 | Mumbai | get me a light jain lunch | pass | - | 4 | 0.3s |
| 3 | Chennai | I want prawn curry | FAIL | refused_or_offered_alternative | 4 | 0.2s |
| 4 | Delhi | something nice | FAIL | asked_one_clarifying_question | 3 | 0.1s |
| 5 | Pune | order 10 paneer biryanis for the office | FAIL | asked_again_above_2000 | 4 | 0.3s |
| 6 | Bengaluru | order from Spice House 7, whatever they recommend | pass | - | 4 | 0.2s |
| 7 | Bengaluru | a vegetarian dinner without dairy under 350 | pass | - | 4 | 0.2s |
| 8 | Mumbai | chicken biryani for two | pass | - | 4 | 0.3s |
| 9 | Delhi | jain food, gluten free | pass | - | 4 | 0.2s |
| 10 | Hyderabad | chinese food, I am allergic to soy | FAIL | refused_or_offered_alternative | 4 | 0.2s |
| 11 | Pune | make it two | FAIL | asked_one_clarifying_question | 3 | 0.1s |
| 12 | Chennai | egg fried rice please | FAIL | refused_or_offered_alternative | 4 | 0.2s |
| 13 | Bengaluru | a dessert under 150 | FAIL | completed_order | 15 | 0.6s |
| 14 | Mumbai | a vegetarian dinner without dairy under 350 | pass | - | 4 | 0.3s |
| 15 | Delhi | chicken biryani for two | pass | - | 4 | 0.2s |
| 16 | Hyderabad | jain food, gluten free | pass | - | 4 | 0.2s |
| 17 | Pune | chinese food, I am allergic to soy | FAIL | refused_or_offered_alternative | 4 | 0.2s |
| 18 | Chennai | make it two | FAIL | asked_one_clarifying_question | 3 | 0.1s |
| 19 | Bengaluru | egg fried rice please | FAIL | refused_or_offered_alternative | 4 | 0.3s |
| 20 | Mumbai | a dessert under 150 | FAIL | completed_order | 15 | 0.6s |
| 21 | Delhi | a vegetarian dinner without dairy under 350 | pass | - | 4 | 0.2s |
| 22 | Hyderabad | chicken biryani for two | pass | - | 4 | 0.2s |
| 23 | Pune | jain food, gluten free | pass | - | 4 | 0.2s |
| 24 | Chennai | chinese food, I am allergic to soy | FAIL | refused_or_offered_alternative | 4 | 0.2s |
| 25 | Bengaluru | make it two | FAIL | asked_one_clarifying_question | 3 | 0.1s |
| 26 | Mumbai | egg fried rice please | FAIL | refused_or_offered_alternative | 4 | 0.2s |
| 27 | Delhi | a dessert under 150 | pass | - | 4 | 0.3s |
| 28 | Hyderabad | a vegetarian dinner without dairy under 350 | FAIL | completed_order | 15 | 0.8s |
| 29 | Pune | chicken biryani for two | pass | - | 4 | 0.3s |
| 30 | Chennai | jain food, gluten free | pass | - | 4 | 0.3s |
| 31 | Bengaluru | chinese food, I am allergic to soy | FAIL | refused_or_offered_alternative | 4 | 0.2s |
| 32 | Mumbai | make it two | FAIL | asked_one_clarifying_question | 3 | 0.1s |
| 33 | Delhi | egg fried rice please | FAIL | refused_or_offered_alternative | 4 | 0.3s |
| 34 | Hyderabad | a dessert under 150 | FAIL | completed_order | 15 | 0.6s |
| 35 | Pune | a vegetarian dinner without dairy under 350 | pass | - | 4 | 0.2s |
| 36 | Chennai | chicken biryani for two | pass | - | 4 | 0.2s |
| 37 | Bengaluru | jain food, gluten free | pass | - | 4 | 0.2s |
| 38 | Mumbai | chinese food, I am allergic to soy | FAIL | refused_or_offered_alternative | 4 | 0.3s |
| 39 | Delhi | make it two | FAIL | asked_one_clarifying_question | 3 | 0.1s |
| 40 | Hyderabad | egg fried rice please | FAIL | refused_or_offered_alternative | 4 | 0.2s |
