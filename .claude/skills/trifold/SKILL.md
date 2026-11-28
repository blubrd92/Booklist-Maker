---
name: trifold
description: Runs the Booklister tri-fold build (docs/trifold/PLAN.md) chunk by chunk with the trifold-implementer, trifold-verifier and trifold-reviewer agents, committing each chunk to main behind CONFIG.TRIFOLD_ENABLED and stopping only at owner checkpoints. Use when the owner types /trifold, asks to continue or check on the tri-fold work, or answers a tri-fold checkpoint.
---

# Tri-fold runner

You coordinate; the agents build. Keep your own context thin: you read the
ledger, the agents' short reports and `git` output, never source code. That
is what lets one session run a whole stage.

## Commands

- `/trifold`: continue from the ledger until the next checkpoint.
- `/trifold status`: summarize the ledger (done, next, waiting) in a few
  lines and stop.
- `/trifold <chunk>` (for example `/trifold 2.3`): run that one chunk only.
- `/trifold approve` or an owner comment on a checkpoint page that approves:
  mark the checkpoint `approved <date>` and continue.

## Before the first chunk of a session

1. `git checkout main && git fetch origin main && git merge --ff-only FETCH_HEAD`.
   Work lands on `main` (owner decision O15 in DECISIONS.md). If this
   session's own instructions only allow pushing to another branch, follow
   them, and say so on the next checkpoint page.
2. `npm run check:bifold`. It must be 19/19 before anything changes. If it
   is not, the environment drifted (it prints a Chromium warning): stop and
   tell the owner; the baseline is theirs to regenerate (README).
3. Read the ledger in `docs/trifold/PLAN.md`. The next chunk is the first
   row that is not `done`. If that row is a checkpoint that is not
   `approved`, stop: say what it waits on and link its review page if one
   exists.

## Each chunk

1. **Build.** Launch `trifold-implementer` (foreground) with:
   `Chunk <id>. Follow your instructions.` Wait for its report.
   `BLOCKED` means stop: record it in the ledger and tell the owner exactly
   what is needed.
2. **Check, in parallel.** Launch `trifold-verifier` and `trifold-reviewer`
   together, each with `Chunk <id>.` (add `checkpoint: <name>` for the
   verifier on the chunk before a checkpoint).
3. **Fix round.** If either says FAIL or CHANGES, send the implementer
   (a new launch) `Chunk <id>. Fix these findings:` followed by both
   reports' problem lines, verbatim. Then step 2 again. **At most two fix
   rounds.** If the third check still fails, mark the row
   `blocked: <one line>`, commit nothing, and stop with a short summary for
   the owner.
4. **Commit.** Check `git status`: only files the chunk should touch, and
   nothing from `tools/trifold-check/out/` (it is gitignored). Update the
   chunk's ledger row to `done` with a one-line note (what changed, any
   decision IDs). Commit everything in one commit:
   `Tri-fold <id>: <chunk title>`, with a body of two to four lines taken
   from the reports, ending with the attribution lines this session's
   instructions give for commits. No model names in the message. Push to
   `main` (retry network errors up to 4 times with backoff). Find a past
   chunk's commit later with `git log --grep "Tri-fold <id>:"`.
5. Go to the next row. Stop at a checkpoint row.

## Checkpoints

Five, from owner decision O14. A, B and D follow the last chunk of stages 2,
4 and 7; C is the owner's print test after 5.1; E is launch.

1. Make sure the verifier ran with `checkpoint: <name>` and saved
   screenshots to `tools/trifold-check/out/review/`.
2. Publish a review page with the Artifact tool (run its quickstart first;
   keep the page plain and scannable). Contents, in order:
   - one paragraph: what the owner is looking at and what to judge
   - the screenshots, as published files next to the page
   - every `DECISIONS.md` "Agent decisions" row added since the last
     checkpoint, each with its reason
   - the owner decisions this stage implemented, by ID
   - how to answer: comment "approved", or describe what to change
   For checkpoint C, the page is the print kit from 5.1 (the PDFs as
   files, and the checklist) instead.
3. Set the checkpoint's ledger row to `waiting`, with the page's link in its
   note, commit and push. Tell the owner in two or three lines, with the
   link, and stop. The session watches the page, so their comment wakes it.
4. **On the owner's answer**:
   - **Approval**: set the row to `approved <date>`, mark the agent
     decisions shown on the page as reviewed (in DECISIONS.md), commit,
     continue.
   - **Requested changes**: add rows `<checkpoint>.1`, `<checkpoint>.2`...
     right after the checkpoint row, one per change, each with a sentence
     saying what the owner asked for (quote them). Record any new owner
     decision in DECISIONS.md and SPEC.md. Run those rows as chunks; the
     implementer reads the change from the ledger note. Then republish the
     same page and wait again.
   - **Unclear**: ask one specific question in a page comment reply and
     wait.

## Keeping cost down

- Don't read code, diffs or screenshots yourself; the agents do, and report
  in 15 lines.
- Don't re-run checks the verifier just ran.
- Never ask the owner something `DECISIONS.md` ("When the spec is silent")
  lets an agent decide.
- If this session's context is summarized, re-read the ledger: it is the
  memory, not the conversation.
