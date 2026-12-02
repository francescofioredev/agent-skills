# system-one impact

How we measure whether system-one makes Claude Code cheaper or better, the baseline taken before v2 went on, and the limits of both. Only aggregates appear here. Raw rows stay on the machine that ran the report.

## Two instruments

1. **Transcript report** (`eval/impact/report.mjs`). Reads Claude Code transcripts for a time window, splits them into tasks, prices every call and labels each task's outcome. It works for a before/after comparison and for the A/B arms the hooks log.
2. **Benchmark** (`eval/impact/bench/`). 24 fixed tasks with synthetic fixtures and a regex grader each, run by `claude -p` with the plugin on and off.

The report measures real work and is noisy. The benchmark is controlled but small. Neither is enough alone.

## Metrics

A task is the span from one real user prompt to the next. A task succeeded when the next prompt is not a correction. Cost is list price over input, output, cache-read and cache-write tokens, for the main thread plus the subagents the task launched.

| metric | formula | bias |
|---|---|---|
| usd_per_task | Σ cost of all tasks ÷ tasks | List prices, not the plan paid; includes each session's last task, which has no outcome |
| cost_per_task | Σ cost of tasks with a known outcome ÷ their count | Cache writes priced at the 5-minute rate unless the transcript splits them |
| cost_per_success | Σ cost of known tasks ÷ successful tasks | Inherits every bias of success_rate; the gate of the ab → live rule |
| success_rate | tasks whose next prompt has p(correction) ≤ 0.6 ÷ tasks with a next prompt | Last task of a session left out; a task abandoned in silence counts as a success; classifier errors drop the task |
| turns_per_task | deduped main-thread assistant messages per task | Counts model calls, not visible replies; subagents excluded |
| peak_context | max over main-thread calls of input + cache read + cache write tokens | Grows with session length; a resumed session starts a new peak |
| compactions | compact_boundary entries per session, auto shown apart | Manual /compact reflects habit, not pressure |
| subagents_per_task | subagent transcripts started in the task, linked by the launching tool_use id | Nested subagents count once each |
| subagent_usd_per_task | Σ cost of those subagents ÷ tasks | Same as cost_per_task |
| tool_calls | tool_use blocks per system-one tool | None beyond the window cut |
| tool_kept_out_tokens | counterfactual read − tool result, floored at 0 | File size read at analysis time; assumes Claude would have read the whole file; 4 chars per token |
| tool_usd | Σ provider calls logged for the tool between its use and its result | Two sessions calling the same tool at once share the match |
| tool_latency_ms | tool_result − tool_use timestamps, p50 and p95 | Includes permission prompts and client queueing |

Intervals are 95% percentile bootstraps over sessions (2000 resamples, seeded), so tasks inside one session move together. The correction classifier is the same one `eval/cost-per-task.mjs` uses (Jev), cached per prompt so a rerun costs nothing.

## Baseline

Taken before the v2 hooks and tools went live: every session the retention window still held, up to 2026-12-01 11:30 UTC. Three workspaces, labelled neutrally. No system-one tool was called in the window.

| scope | sessions | tasks (known) | $/task | $/success | success rate | turns/task | peak context | compactions/session |
|---|---|---|---|---|---|---|---|---|
| overall | 40 | 339 (299) | 9.54 [6.71, 12.76] | 10.10 [6.91, 13.78] | 0.876 [0.834, 0.916] | 18.1 [15.2, 21.8] | 287k [262k, 314k] | 0.57 [0.35, 0.80] |
| workspace A (platform monorepo) | 23 | 189 (166) | 8.61 [5.76, 12.00] | 9.85 [6.20, 14.64] | 0.886 [0.817, 0.936] | 19.1 [16.0, 22.8] | 277k [241k, 312k] | 0.65 [0.39, 0.91] |
| workspace B (personal project) | 7 | 97 (90) | 6.66 [2.45, 11.60] | 8.14 [3.28, 12.99] | 0.844 [0.729, 0.917] | 12.4 [8.1, 17.6] | 338k [279k, 405k] | 0.71 [0.14, 1.43] |
| workspace C (client services and wiki) | 10 | 53 (43) | 18.13 [7.04, 37.53] | 14.87 [2.98, 24.22] | 0.907 [0.774, 1.00] | 25.1 [15.3, 54.0] | 275k [237k, 307k] | 0.30 [0, 0.80] |

Overall, subagents run 3.44 per task [1.20, 7.35] and cost $8.00 per task [5.36, 11.11]: most of the spend is in subagents, not the main thread. Labelling the 299 known tasks cost $0.008 in classifier calls.

## Browser baseline

Taken before the browser hooks went live: every Chrome session the retention window still held, up to 2026-12-01 16:38:34 UTC. 39 of the 182 sessions scanned called a Chrome tool, across 14 projects.

| measure | value |
|---|---|
| Chrome tool calls | 4,082 (`computer` 2,892, `navigate` 357, `javascript_tool` 334) |
| `computer` actions | `screenshot` 964, `wait` 674, `left_click` 637, `scroll` 282, `type` 122, `zoom` 112 |
| Images returned | 1,328, mean 775 estimated tokens, 1.03M in all |
| Images inside `browser_batch` results | 799 of 1,328 |
| Images per session | median 13, p90 110, max 214 |
| Image share of peak context | median 1.8%, mean 4.2%, p90 11.6%, max 33.6% |
| Image share of Chrome-session cost | 0.4% [0.2%, 0.7%] |
| Image cost split | cache reads 69%, cache writes 31% |
| Highest single session | 9.8% (76 images) |
| Clicks by coordinate / by `ref` | 579 / 95 |
| Screenshots with `scale` below 1 | 898 of 1,076 |
| `find` / `read_page` / `form_input` calls | 99 / 17 / 3 |

Ceiling if each screenshot cost a quarter of today's tokens: 75% of the image cost saved, 0.3% of Chrome-session cost. The 14 sessions with 30 or more images hold 83% of the image cost.

Method: an image costs its estimated tokens (long edge cut to 1568 px, then width × height ÷ 750, at most 1,600) at the cache-read rate of every later call in the same thread until the next compaction, plus one cache write at the next call. Streaming duplicates and forked files count once. The interval is a bootstrap over sessions (2,000 draws, seed 1). Costs are list price, so they are estimates; with 39 sessions the per-project rows are single digits and their intervals are wide.

Rerun, outside the repo:

```bash
node plugins/system-one/eval/impact/report.mjs --browser --all-projects \
  --to 2026-12-01T16:38:34Z --out <dir>/browser
```

Drop `--to`, or set `--from`, to measure a later window; pass `--projects-root <dir>` once per extra config dir. `--workspace "name=<cwd>"` limits the scan to one project, `--json` prints the aggregates.

## Reading the effect

**Before/after.** Run the report on a window after go-live with the same workspaces and compare the intervals. Overlapping intervals mean no measurable change; with 40 sessions only a large effect will show.

**A/B.** With `--ab router,trim` the report splits sessions into the live and shadow arm of each hook, from the arm the hook logged or else the same hash the hook uses. It reports live − shadow with a bootstrap interval and a verdict:

- `not enough tasks` while either arm has fewer than 100 tasks with a known outcome;
- `go-live` when live has a lower cost_per_success and no lower success_rate;
- `hold` otherwise.

## Benchmark

Two tiers. The base tier is 24 tasks, 4 per type: root cause in a long log, extraction from a PDF or screenshot, design-vs-built differences between two screenshots, issue triage by meaning, tool choice (claim checks, picking one note out of 41, classifying tickets), and one fact in a large YAML, CSV, JSON or Markdown file. Every fixture is synthetic: text fixtures are generated from a fixed seed, images and PDFs are rendered once from synthetic HTML and committed. Each prompt asks for a final `ANSWER:` line, graded by case-insensitive regexes (must match, any of, must not match).

The hard tier is 4 tasks: a log longer than Read's 2,000-line window where a flag rollout hides among flag and payment noise (`big`), and three sets of 12 to 15 screenshots to compare (`images`). Each has near decoys that a keyword search finds first. They are what survived a pilot of 12 candidates, run once per arm on sonnet and haiku: a task stayed only if haiku failed it without the plugin or sonnet spent at least twice the base median ($0.06) on it. Chat exports, catalogs, 250 notes, 300 issues, 200 tickets and a 26-page contract were all solved by haiku without the plugin and cost sonnet under $0.06, so they were dropped. The log is generated at run time; the 39 screenshots are committed, about 0.8 MB. `--tasks base`, `--tasks hard` or a list of task ids picks what runs.

Each run starts in a fresh directory with `claude -p --restricted --no-session-persistence --permission-mode dontAsk` and claude.ai connectors off, the same model, budget and built-in tools on both arms: `Read,Grep,Glob,Bash,Skill,ToolSearch`, without `Agent`. Bash is allowed by name, so under dontAsk it runs any command without a prompt, writes included, not only read-only ones; run the benchmark where the task directory is disposable. The on arm adds `--plugin-dir` and allows the system-one MCP tools. `--models sonnet,haiku` runs every task, arm and run once per model (`--model` still sets one).

Each run's row records the model, tier, cost, turns, wall time, tokens and plugin spend, plus how the model reached the plugin: calls per system-one tool (`plugin_tools`), ToolSearch calls and whether one returned a system-one tool (`toolsearch_calls`, `toolsearch_found_plugin`), Skill calls (`skill_calls`) and plugin tool results that came back as errors (`plugin_errors`). Reports are split by model, then by tier, with a paired task bootstrap on the on − off difference, and an adoption table gives, per model and type, the share of on runs that called any system-one tool and which tools. `--max-total-usd` stops starting runs once that much Claude spend is logged. `--estimate --rows a.jsonl,b.jsonl` prices a full run per model and tier from earlier rows; a cell with no rows is scaled from the other model's ratio between tiers and marked imputed.

### Run 1 (2026-12-01)

Not comparable 1:1 with later runs: base tier only, sonnet only, and both arms had `Read,Grep,Glob` without Bash, Skill or ToolSearch.

Run on 2026-12-01: 24 tasks × 2 arms × 3 runs, sonnet, $0.50 budget per run, concurrency 2. The plugin loaded on all 72 on runs. Intervals are 95% bootstrap over tasks (2000 resamples), and each difference is paired by task. Context tokens per run are input plus cache read plus cache write. Spend: $4.96 of Claude usage and $0.0011 of plugin calls.

| type | arm | runs | success | $/run | context tokens | output tokens | wall s |
|---|---|---|---|---|---|---|---|
| overall | off | 72 | 72/72 | 0.0348 [0.0246, 0.0461] | 31.7 [20.4, 45.5]k | 763 | 9.4 [6.7, 12.7] |
| overall | on | 72 | 72/72 | 0.0341 [0.0244, 0.0472] | 43.0 [27.3, 66.8]k | 879 | 10.2 [7.1, 14.7] |
| log | off | 12 | 12/12 | 0.0730 [0.0587, 0.0958] | 86.3 [64.6, 123.5]k | 2514 | 24.5 [18.5, 34.0] |
| log | on | 12 | 12/12 | 0.0844 [0.0551, 0.1277] | 127.1 [73.4, 215.1]k | 2917 | 27.1 [17.6, 42.3] |
| extract | off | 12 | 12/12 | 0.0228 [0.0133, 0.0392] | 15.6 [12.4, 21.5]k | 223 | 4.6 [4.0, 5.4] |
| extract | on | 12 | 12/12 | 0.0241 [0.0140, 0.0394] | 26.3 [17.7, 38.2]k | 357 | 6.3 [4.1, 8.5] |
| design | off | 12 | 12/12 | 0.0203 [0.0197, 0.0212] | 14.1 [14.1, 14.1]k | 487 | 6.2 [5.9, 6.5] |
| design | on | 12 | 12/12 | 0.0208 [0.0203, 0.0216] | 19.5 [19.5, 19.5]k | 479 | 6.2 [5.9, 6.5] |
| triage | off | 12 | 12/12 | 0.0374 [0.0197, 0.0527] | 20.9 [14.2, 26.3]k | 337 | 6.0 [5.0, 7.4] |
| triage | on | 12 | 12/12 | 0.0339 [0.0189, 0.0489] | 33.8 [24.0, 41.8]k | 554 | 7.8 [6.7, 8.9] |
| choice | off | 12 | 12/12 | 0.0386 [0.0154, 0.0763] | 36.7 [15.7, 71.1]k | 537 | 8.2 [6.2, 10.5] |
| choice | on | 12 | 12/12 | 0.0241 [0.0151, 0.0331] | 27.2 [19.4, 34.9]k | 489 | 6.9 [6.1, 7.9] |
| large | off | 12 | 12/12 | 0.0164 [0.0118, 0.0215] | 16.8 [13.3, 18.8]k | 482 | 6.7 [5.1, 8.5] |
| large | on | 12 | 12/12 | 0.0173 [0.0122, 0.0225] | 24.0 [19.3, 26.4]k | 478 | 6.7 [5.3, 8.2] |

| type | $/run on − off | context on − off | wall on − off | plugin calls/run | plugin $/run |
|---|---|---|---|---|---|
| overall | -0.0007 [-0.0076, 0.0053] | +11.2 [1.8, 23.1]k | +0.8 [-0.2, 2.0] s | 0.08 | 0.00002 |
| log | +0.0113 [-0.0036, 0.0318] | +40.8 [8.5, 91.7]k | +2.7 [-0.9, 8.3] s | 0 | 0 |
| extract | +0.0014 [0.0003, 0.0032] | +10.7 [5.4, 16.7]k | +1.8 [0.0, 3.5] s | 0.50 | 0.00010 |
| design | +0.0005 [0.0003, 0.0007] | +5.4 [5.4, 5.4]k | +0.0 [-0.2, 0.3] s | 0 | 0 |
| triage | -0.0035 [-0.0101, 0.0030] | +12.8 [7.7, 18.5]k | +1.7 [0.5, 3.7] s | 0 | 0 |
| choice | -0.0146 [-0.0443, 0.0011] | -9.6 [-41.0, 8.6]k | -1.3 [-3.6, -0.1] s | 0 | 0 |
| large | +0.0008 [0.0004, 0.0015] | +7.2 [5.8, 8.2]k | +0.0 [-0.3, 0.3] s | 0 | 0 |

On this benchmark the plugin did not help. Both arms solved every run, so success rate cannot tell them apart: these tasks are within reach of sonnet with built-in tools alone. The model called a system-one tool in 3 of 72 on runs, 6 calls in all, every one an extract call on extract tasks, and 5 of the 6 returned an API error (3 used a field type the API rejects, 2 sent more pages than it accepts). It then answered from its built-in tools. Loading the plugin adds 5k to 13k context tokens per run, mostly cached, which costs $0.0005 to $0.0014 more per run on design, large and extract, where nothing else changed. Log tasks took more context on the on arm and cost +$0.0113 per run, an interval that includes zero. Choice tasks ran 1.3 s faster with the plugin loaded although no plugin tool was called there, so the plugin's instructions or hooks did it, not its models; their cost interval includes zero. Overall, cost per run moves by −$0.0007 [−0.0076, 0.0053]: no measurable saving or loss.

A 3-task pilot came first. Its first version cost $1.48 to $2.34 per run because claude.ai connectors survive `--restricted` and add their full tool schemas, about 450k tokens, to the second API call of every run. The runner now sets `ENABLE_CLAUDEAI_MCP_SERVERS=false`; the plugin's own MCP server still connects.

### Run 2 (2026-12-01)

Plugin 0.3.0, so `tool_loading` is `core`: `find_in`, `judge`, `rerank`, `extract` and `verify_quote` load up front, while `compare_screens` and `forecast` wait behind tool search. Both arms have `Read,Grep,Glob,Bash,Skill,ToolSearch`.

Run on 2026-12-01: 28 tasks × 2 arms × 3 runs, sonnet and haiku, $1 budget per run, concurrency 2, in three batches of one run each under a total cap. The plugin loaded on all 168 on runs. Spend: $7.83 of Claude usage and $0.066 of plugin calls. Intervals are 95% bootstrap over tasks, paired by task.

| model | type | success off | success on | $/run off | $/run on | plugin calls/on run |
|---|---|---|---|---|---|---|
| sonnet | overall | 84/84 | 83/84 | 0.0423 | 0.0443 | 0.39 |
| sonnet | log | 12/12 | 12/12 | 0.0517 | 0.0528 | 0 |
| sonnet | extract | 12/12 | 12/12 | 0.0356 | 0.0342 | 0.50 |
| sonnet | design | 12/12 | 12/12 | 0.0321 | 0.0381 | 0.17 |
| sonnet | triage | 12/12 | 12/12 | 0.0338 | 0.0323 | 0 |
| sonnet | choice | 12/12 | 12/12 | 0.0386 | 0.0379 | 0 |
| sonnet | large | 12/12 | 12/12 | 0.0299 | 0.0338 | 0 |
| sonnet | big | 3/3 | 3/3 | 0.0751 | 0.0713 | 0 |
| sonnet | images | 9/9 | 8/9 | 0.0741 | 0.0838 | 2.78 |
| haiku | overall | 83/84 | 81/84 | 0.0032 | 0.0034 | 0.21 |
| haiku | log | 12/12 | 12/12 | 0.0057 | 0.0059 | 0 |
| haiku | extract | 12/12 | 12/12 | 0.0021 | 0.0023 | 0.50 |
| haiku | design | 12/12 | 12/12 | 0.0020 | 0.0024 | 0.42 |
| haiku | triage | 12/12 | 12/12 | 0.0032 | 0.0031 | 0 |
| haiku | choice | 12/12 | 12/12 | 0.0026 | 0.0025 | 0 |
| haiku | large | 12/12 | 12/12 | 0.0023 | 0.0025 | 0.33 |
| haiku | big | 3/3 | 3/3 | 0.0070 | 0.0080 | 0 |
| haiku | images | 8/9 | 6/9 | 0.0041 | 0.0045 | 0.33 |

$/run here is Claude spend only. The on − off difference in total $/run (Claude plus plugin), success rate and wall time:

| model | tier | $/run on − off | success on − off | wall on − off |
|---|---|---|---|---|
| sonnet | all | +0.0024 [−0.0004, 0.0055] | −0.012 [−0.036, 0] | +1.5 [0.4, 2.8] s |
| sonnet | base | +0.0013 [−0.0012, 0.0035] | 0 | +0.9 [0.0, 1.9] s |
| sonnet | hard | +0.0093 [−0.0037, 0.0223] | −0.083 [−0.25, 0] | +5.5 [1.6, 9.4] s |
| haiku | all | +0.0005 [0.0002, 0.0009] | −0.024 [−0.071, 0] | +1.6 [0.9, 2.2] s |
| haiku | base | +0.0005 [0.0001, 0.0010] | 0 | +1.6 [0.9, 2.3] s |
| haiku | hard | +0.0006 [0.0003, 0.0010] | −0.167 [−0.5, 0] | +1.5 [−0.5, 3.5] s |

Adoption: the share of on runs that called any system-one tool, the tools called, and the earlier rate where there is one. Run 1 is sonnet on the base tier without Bash, Skill or ToolSearch; the pilot is the hard tier at one run per arm. Both ran before 0.3.0, with every tool behind tool search.

| model | type | on runs | used plugin | tools | before 0.3.0 |
|---|---|---|---|---|---|
| sonnet | extract | 12 | 6 | extract×6 | 3/12 (Run 1) |
| sonnet | design | 12 | 2 | compare_screens×2 | 0/12 (Run 1) |
| sonnet | images | 9 | 8 | extract×25 | 3/3 (pilot), extract×15 |
| sonnet | log, triage, choice, large, big | 51 | 0 | – | 0/48 (Run 1), 0/1 (pilot) |
| haiku | extract | 12 | 6 | extract×6 | – |
| haiku | design | 12 | 5 | compare_screens×5 | – |
| haiku | large | 12 | 4 | find_in×4 | – |
| haiku | images | 9 | 1 | extract×3 | 0/3 (pilot) |
| haiku | log, triage, choice, big | 39 | 0 | – | 0/1 (pilot) |

Adoption rose, most on haiku, which called no system-one tool before 0.3.0 and now uses one in 16 of 84 on runs. Sonnet went from 3 of 72 base on runs in Run 1 to 8 of 72. On images it called `extract` in 8 of 9 runs with no errors and three ToolSearch calls in all; in the pilot every image run first needed ToolSearch, and 8 of 15 calls failed with an API error that 0.3.0 fixes. On design tasks sonnet loaded the deferred `compare_screens` through ToolSearch in all 12 runs but called it in only 2; haiku called it in 5. Neither model called a system-one tool on log, triage, choice or big tasks.

The 8 plugin errors were all input limits, not API failures. `extract` refused the 5-page PDF in `extract-po` (at most 4 images and PDF pages per call) in 3 sonnet and 3 haiku runs. `find_in` refused the 27,014-line file in `large-catalog` (at most 16,320 lines) in 2 haiku runs. Every one of those runs then answered from built-in tools and succeeded.

The plugin still did not help on this benchmark. On the base tier both models solved every run on both arms, and the on arm cost $0.0013 more per run on sonnet, an interval that includes zero, and $0.0005 [0.0001, 0.0010] more on haiku. It added 0.9 s per run on sonnet and 1.6 s on haiku. On the hard tier, haiku failed `images-odd-build` in 3 of 3 on runs and 1 of 3 off runs, and in none of those failed runs did it call a plugin tool. Sonnet failed one `images-receipts` run after four `extract` calls, missing three of the receipt numbers. These hard-tier success differences have intervals that reach zero.

## Browser benchmark

Does the `browser-lean` skill, alone or with the `browse` hook, cut tokens on browser tasks without losing success? Ten synthetic pages, each served by a throwaway HTTP server on `localhost` for one run: a signup form, settings toggles, a sortable table, a form with an error flow, look-alike buttons, a long page, a checkout, a search with filters, a modal and dependent selects. The pages load nothing from outside localhost. Each task is graded in code: a final `ANSWER:` line, the submissions the page made to its server, or both.

Each run is `claude -p --chrome --restricted --no-session-persistence --permission-mode dontAsk` with claude.ai connectors off, in a fresh directory, with `Read,Grep,Glob,Skill,ToolSearch` and the Chrome tools allowed; no Bash, so every request the server logs comes from the browser. Three arms: `off`; `skill`, the skill loaded through a wrapper plugin; and `skill+hook`, which also loads system-one with `browse=live` and every other feature at its default, off. Every arm also loads a PreToolUse guard that denies `navigate` and `tabs_create_mcp`, alone or inside `browser_batch`, to any URL off the run's origin, and denies the call if it cannot check it. Runs go one at a time. When a run ends, the page closes itself or the CLI closes its tab, and a beacon tells the server; on macOS the runner also checks that no tab is left on the run's origin.

Each row records success, cost, turns, wall time, tokens, screenshots and their pixel sizes, image tokens estimated as width × height / 750 from the vision docs, clicks by ref and by coordinate, `read_page`, `find` and other Chrome tool calls, whether the skill was invoked, navigations off the run's origin, and whether the tab closed.

### Pilot (2026-12-01)

3 tasks (`settings`, `table`, `error-flow`) × 3 arms × 1 run, sonnet, $0.50 budget per run. Spend: $1.15 of Claude usage, $0 of plugin calls. Every run succeeded, closed its tab and stayed on its origin. Intervals are 95% paired bootstrap over 3 tasks, so they are wide.

| arm | success | $/run | context tokens | screenshots | image tokens (est) | ref / coord clicks | read_page | wall s |
|---|---|---|---|---|---|---|---|---|
| off | 3/3 | 0.1375 | 177.0k | 2.0 | 3,246 | 0.7 / 1.7 | 1.0 | 25.9 |
| skill | 3/3 | 0.1172 | 170.1k | 0.3 | 136 | 1.0 / 0 | 1.7 | 25.4 |
| skill+hook | 3/3 | 0.1281 | 183.3k | 0.3 | 136 | 1.0 / 0 | 1.7 | 26.6 |

Against `off`, the skill cut $0.020 per run [−0.055, +0.003] and the skill with the hook $0.009 [−0.017, −0.004]. Context tokens moved −6.9k and +6.3k, both intervals spanning zero. On `settings` the off run took 5 screenshots and clicked by coordinate 5 times; with the skill it took 1 and clicked by ref. The hook rewrote nothing: every skill-arm screenshot already carried `scale`, and the off arm passed `scale` itself in 4 of its 6.

From these rows the full run was estimated at 180 runs, about $12.70 and 1.5 hours.

### Full run (2026-12-02)

10 tasks × 3 arms × 3 runs on sonnet and haiku: 180 runs, $0.50 budget per run, $13.50 cap. Spend: $10.45 of Claude usage, $0 of plugin calls, 87 minutes. The runner reported every tab closed, but 142 run tabs and 86 blank tabs stayed open: its macOS check asks Chrome over AppleScript, which reached a headless Chrome another tool had started instead of the browser in use. One haiku `off` run tried to leave its origin and the guard denied it. Intervals are 95% paired bootstrap over the 10 tasks.

| model | arm | success | $/run | turns | context tokens | screenshots | image tokens (est) | ref / coord clicks | wall s |
|---|---|---|---|---|---|---|---|---|---|
| sonnet | off | 30/30 | 0.1085 | 13.6 | 144.8k | 1.8 | 1,682 | 1.2 / 1.3 | 28.6 |
| sonnet | skill | 30/30 | 0.1063 | 14.1 | 152.0k | 0.3 | 190 | 1.8 / 0 | 26.0 |
| sonnet | skill+hook | 30/30 | 0.1098 | 13.7 | 174.9k | 0.2 | 95 | 1.7 / 0 | 26.2 |
| haiku | off | 30/30 | 0.0078 | 14.5 | 210.9k | 1.9 | 2,952 | 0.6 / 1.5 | 29.3 |
| haiku | skill | 29/30 | 0.0078 | 17.0 | 237.6k | 0.6 | 285 | 1.9 / 0.3 | 31.6 |
| haiku | skill+hook | 29/30 | 0.0079 | 15.9 | 247.7k | 0.9 | 421 | 1.6 / 0.3 | 32.5 |

- The skill cuts image tokens by about 90%: sonnet −1,492 per run [−3,620, −258], haiku −2,667 [−4,438, −1,030]. Clicks by coordinate almost disappear.
- Cost per run does not move: sonnet −$0.002 [−0.018, +0.008], haiku $0.000 [−0.0006, +0.0006]. Images were a small share of each run, and the `read_page` and `find` calls that replace them cost about as much context. The one task where the skill pays is `settings`, with many toggles: sonnet $0.191 → $0.127 per run, haiku $0.011 → $0.009.
- `skill+hook` carries about 2k more context tokens per turn than `skill` (sonnet +30.1k per run against `off` [+14.1k, +46.2k]). That is the five core system-one tools loaded with the plugin (`tool_loading`), not the hook.
- The hook had nothing to rewrite. Every screenshot in both skill arms already passed `scale` below 1, including the haiku runs that never invoked the skill, so the skill's description alone is enough. In `off`, sonnet passed `scale` itself in 44 of 53 screenshots, haiku in 7 of 56.
- Sonnet invoked the skill in 60 of 60 runs, haiku in 36 of 60. The two failures are haiku, one per skill arm (`modal`: wrong answer; `settings`: not saved); success −0.033 [−0.1, 0].

The skill is worth keeping for pages with many controls and costs nothing measurable elsewhere. The `browse` hook adds nothing on top of it.

```bash
node plugins/system-one/eval/browser/bench.mjs --list
node plugins/system-one/eval/browser/bench.mjs --tasks pilot --arms off,skill,skill+hook --model sonnet --max-total-usd 1.5 --out <dir>/pilot --work <tmp>
node plugins/system-one/eval/browser/bench.mjs --estimate --rows <dir>/pilot/runs.jsonl --models sonnet,haiku --runs 3
node plugins/system-one/eval/browser/bench.mjs --models sonnet,haiku --runs 3 --max-total-usd 13.5 --out <dir>/full --work <tmp>
```

It drives the Chrome connected to Claude in Chrome; run it while nothing else uses that browser.

## Rerun

From the repo root. Output goes outside the repo, for example `~/.local/share/system-one/eval/impact/<date>/`.

```bash
# baseline or after: one --workspace per workspace, name=cwd[,cwd...]
node plugins/system-one/eval/impact/report.mjs \
  --workspace "workspace A=<cwd>" --workspace "workspace B=<cwd>" \
  --from 2026-12-01T11:30:00Z --to <iso> --out <dir>/out

# A/B arms of the hooks, from the provider and shadow logs in the data dir
node plugins/system-one/eval/impact/report.mjs --workspace "all=<cwd>" --ab router,trim --out <dir>/ab

# benchmark: render fixtures once, dry-run, pilot, then estimate a full run
node plugins/system-one/eval/impact/bench/bench.mjs --render
node plugins/system-one/eval/impact/bench/bench.mjs --dry-run --out <dir>/bench --work <tmp>
node plugins/system-one/eval/impact/bench/bench.mjs --tasks hard --models haiku,sonnet --runs 1 --max-total-usd 2 --out <dir>/pilot --work <tmp>
node plugins/system-one/eval/impact/bench/bench.mjs --estimate --rows <dir>/run1/runs.jsonl,<dir>/pilot/runs.jsonl --models sonnet,haiku --runs 3
```

Transcripts are read from the standard Claude Code projects dir; pass `--projects-root <dir>` once per extra config dir. The report needs the classifier credentials of the main plugin unless `--no-classify` is passed or a labels file covers the tasks. `--modes router=live,trim=shadow` sets the hook modes for the benchmark's on arm; `--bare` runs without user settings and needs an API key.

## Limits

- **Retention.** Claude Code keeps about a month of transcripts, so the baseline is 40 sessions. Workspace C's interval spans a factor of five.
- **List prices.** Costs are what the tokens would cost at list price, not what a subscription pays.
- **Success is a proxy.** A correction in the next prompt marks failure; silence marks success.
- **Arms by hash.** Sessions from before the hooks logged their arm fall back to the hook's hash. The report counts each source.
- **Benchmark cost.** Most of a run's cost is the CLI's own system prompt and tools, the same on both arms; only the difference speaks to the plugin.
- **Small benchmark.** 28 tasks with three runs per arm detect only large differences. In Run 2 every base task succeeded on both arms with both models, so success rate discriminates only on the hard tier.
