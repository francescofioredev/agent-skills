---
name: system-one-tools
description: Use when a long file or log has one question to answer, when a yes/no, a pick or a score is all you need, when many candidates (search hits, files, issues) must be ranked, when fields must come out of a PDF, screenshot or long text, when a quote or claim must be checked against its source, when a built page is compared with its design, or when the user asks how much of the rate limit is left. Says which system-one tool (find_in, judge, rerank, extract, verify_quote, compare_screens, forecast) beats a subagent or a full Read, and how to read its answer.
---

# system-one-tools

Small typed models answer narrow questions for a fraction of a cent and in a few seconds. Use them where a subagent or reading a whole file would cost far more for the same answer. Every result carries `usd`.

## When a tool beats a subagent or a full Read

| You need | Tool |
|---|---|
| The lines of a long log or file that answer one question | `find_in` |
| A yes/no, a pick from options, or a 0–N score about text or an image | `judge` |
| The best few of many snippets, files, issues or search hits | `rerank` |
| Typed fields (dates, totals, names, enums, lists) out of text, a PDF or screenshots | `extract` |
| Whether a quote or claim is backed by its source | `verify_quote` |
| A first pass on how a built page differs from its design | `compare_screens` |
| How much of the five-hour or weekly rate limit will be used by reset | `forecast` |

## When it does not

- Multi-step reasoning, plans, or anything that chains several answers.
- Writing or changing code.
- Counting, arithmetic and dates: do them in code. `forecast` already does its arithmetic in code.
- Anything that needs the conversation, the user's intent or earlier turns: the tools see only what you pass.

## Reading the answer

- `unsettled: true`, `verdict: "unsettled"`, or an error means **do it yourself**. It never means "no".
- `find_in`: `found` gives line ranges with their text; read around them if you need more. `not here` is a confident miss. `unsettled` means the lines it returns are the best guesses; check them.
- `judge`: `p_true` for a yes/no, `probabilities` and `confidence` for a choice or score. Options are shuffled, so order does not bias the pick.
- `extract`: each field has `value`, `p_null` and `confidence`. A null `value` with a high `p_null` means the source lacks it. A `guess` comes only beside its `p_null`; never pass a guess on as fact.
- `verify_quote`: `verified` with `method: "exact"` is a string match done in code. Otherwise Jev read the section: `verified`, `contradicted` or `unsupported`.
- `compare_screens` lists the aspects that differ (`layout`, `spacing`, `type`, `colour`, `missing_content`, `extra_content`), then `missing`, `different` and `unsure` elements. Pass `elements` as role plus visible text read off the reference ("button New demo"); named elements catch far more than the generic regions. Check each `unsure` element yourself. It points your own side-by-side look; it is not a sign-off.
- `forecast` returns the Clairic forecast and the code baseline side by side. When they disagree, say so; the baseline is the fallback.

## Credentials

`find_in`, `judge` on text, `rerank` and `verify_quote` use Jev (`TYPESAFE_API_KEY`). `extract`, `judge` on images, `compare_screens` and the Clairic half of `forecast` use Cloudflare Workers AI. Without Cloudflare credentials those return an error that says `Cloudflare credentials missing`; `forecast` still returns its baseline. Do the work yourself and tell the user once which credential is missing.
