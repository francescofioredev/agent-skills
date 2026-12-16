---
name: codex-writer
description: >-
  Hand any text meant for people to the Codex CLI (ChatGPT models) instead of writing it yourself.
  Use for emails, WhatsApp/LinkedIn/Telegram messages, site and landing copy, posts, proposals,
  letters and replies to clients, leads, offices or suppliers, in any language. Claude gathers the
  facts and writes a thin brief; Codex writes; Claude checks the facts and sends corrections back to
  Codex. Not for commits, PRs, code comments, technical docs or chat replies to the user.
  Triggers: "write the email", "reply to", "message for", "site copy", "LinkedIn post", "draft",
  "scrivi una mail", "rispondi a", "copy del sito", "codex writer".
---

# codex-writer

For text a person will read as written by the user (or their company, or a client's brand), Claude does not write the prose. Claude is the editor: facts, brief, checks. Codex is the writer.

## Split of work

| Claude | Codex |
|---|---|
| Gathers and verifies the facts (notes, CRM, email thread, site, memory) | Writes the text from the brief |
| Writes the brief | Rewrites on correction notes |
| Checks the output against the brief | — |
| Formats for the channel (email HTML, CMS, site component) without touching wording | — |

Claude never rewrites Codex's wording, not even one word. A wrong fact, a missing required point or a banned thing goes back to Codex as a correction note.

## The brief is thin

Codex writes better when Claude does not tell it how to write. A brief carries the situation and the facts, never the form: no paragraph order, no prescribed sentences, no tone adjectives, no word counts, no lists of clichés to avoid. Every rule Claude adds pulls the text toward Claude's own idea of a good email, which is the AI-sounding text this skill exists to avoid.

Allowed in a brief: who writes, who reads, the purpose, the verified facts, and only the hard constraints (a point that must be there, a thing that must not be said, a channel limit such as an SMS length). When in doubt, leave it out and judge the output.

## Procedure

1. **Facts.** Collect every fact the text may use. Only verified ones go in; leave out anything uncertain. Load the user's rules that are hard constraints (a name never to mention, a required point); style preferences are not constraints.
2. **Brief.** Fill `references/brief-template.md` in a scratch folder. For a reply, paste the message being answered verbatim. Re-read it and cut anything that describes form.
3. **Write.** `<this skill's folder>/scripts/codex-write.sh <brief.md> <out.md>` (absolute paths). Keep the printed `session:` id. Model and reasoning effort default in the script; override with `CODEX_WRITER_MODEL` / `CODEX_WRITER_EFFORT`.
4. **Check**, in this order:
   - every fact is in the brief; nothing invented (names, numbers, dates, services, promises)
   - every "Must" is there, nothing from "Don't"
   - names spelled as in the sources
   - ask: "What makes this obviously AI?" Quote the lines that give it away; in the correction note say only that they read as machine-written, never how to fix them
   - ask: "Does it state a fact, name, number, date or citation that is not in the brief?" Any hit is a fix
5. **Correct.** If a check fails, write a short correction note: what is wrong, quoting the line, and the right fact. Never a rewritten sentence, never style advice of Claude's own; the user's style feedback is passed on in their words. Run `codex-write.sh <note.md> <out.md> --resume <session>`. At most 3 rounds; then show the best version and list what is still off.
6. **Deliver.** Show the text as Codex wrote it, then one line in the user's language: which Codex model wrote it, and whether the checks passed or what is still open.
7. **Format.** Apply channel formatting only after the user approves the text, keeping the wording unchanged.

## Variants

For hero lines, subject lines or slogans, ask for 3 options in one brief and let the user pick. Do not run several models per text in daily use: pick one by comparing models on a few real briefs, then set it as the default.

## When Codex fails

If the CLI errors, is logged out or times out, say so and stop. Do not fall back to writing the text yourself unless the user asks.
