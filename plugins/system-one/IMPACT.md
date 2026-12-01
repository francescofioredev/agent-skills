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

24 tasks, 4 per type: root cause in a long log, extraction from a PDF or screenshot, design-vs-built differences between two screenshots, issue triage by meaning, tool choice (claim checks, picking one note out of 41, classifying tickets), and one fact in a large YAML, CSV, JSON or Markdown file. Every fixture is synthetic: text fixtures are generated from a fixed seed, images and PDFs are rendered once from synthetic HTML and committed. Each prompt asks for a final `ANSWER:` line, graded by case-insensitive regexes (must match, any of, must not match).

Each run starts in a fresh directory with `claude -p --restricted --no-session-persistence --permission-mode dontAsk`, the same model, budget and built-in tools on both arms. The on arm adds `--plugin-dir` and allows the system-one MCP tools. The runner records cost, turns, wall time, tokens, plugin calls and plugin spend per run, and reports per arm with a paired task bootstrap on the on − off difference.

### Pilot

3 tasks (one log, one design, one extract) × 2 arms × 1 run, sonnet, `--max-budget-usd 1`.

| arm | runs | success | $/run | turns | wall |
|---|---|---|---|---|---|
| off | 3 | 1/3 | 1.48 | 3.0 | 16.9 s |
| on | 3 | 0/3 | 2.34 | 3.3 | 18.9 s |

The pilot is **not a result**. 5 of 6 runs stopped on the budget cap, at $1.80 to $3.41, with a few thousand visible tokens. The plugin loaded on every on run but was called 0.33 times per run. The cost sits in the second API call of each run, which writes a one-hour cache entry of 200k–450k tokens that the run's own usage does not explain, and in the cap being checked only after a call returns.

Full-run estimate at the pilot's mean ($1.91 and 17.9 s per run): 144 runs (24 × 2 × 3), about $275 and 0.36 h at concurrency 2. This is inflated by the cache issue above; resolve it before a full run.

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
node plugins/system-one/eval/impact/bench/bench.mjs --tasks log-pool,design-nav,extract-invoice --runs 1 --out <dir>/pilot --work <tmp>
node plugins/system-one/eval/impact/bench/bench.mjs --estimate --out <dir>/pilot --runs 3
```

Transcripts are read from the standard Claude Code projects dir; pass `--projects-root <dir>` once per extra config dir. The report needs the classifier credentials of the main plugin unless `--no-classify` is passed or a labels file covers the tasks. `--modes router=live,trim=shadow` sets the hook modes for the benchmark's on arm; `--bare` runs without user settings and needs an API key.

## Limits

- **Retention.** Claude Code keeps about a month of transcripts, so the baseline is 40 sessions. Workspace C's interval spans a factor of five.
- **List prices.** Costs are what the tokens would cost at list price, not what a subscription pays.
- **Success is a proxy.** A correction in the next prompt marks failure; silence marks success.
- **Arms by hash.** Sessions from before the hooks logged their arm fall back to the hook's hash. The report counts each source.
- **Benchmark cost.** Until the cache-write issue is understood, benchmark cost per run reflects the CLI, not the plugin.
- **Small benchmark.** 24 tasks detect only large differences; three runs per task per arm is the planned minimum.
