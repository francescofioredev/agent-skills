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
- **Small benchmark.** 28 tasks with three runs per arm detect only large differences. In Run 1 every base task succeeded on both arms, so success rate discriminates only on the hard tier and on haiku.
