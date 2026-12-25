---
name: trifold
description: Runs the Booklister tri-fold build (docs/trifold/PLAN.md) chunk by chunk with the trifold-implementer, trifold-verifier and trifold-reviewer agents, committing each chunk to the trifold branch and merging into main only when the owner approves the final checkpoint (E). Use when the owner types /trifold, asks to continue or check on the tri-fold work, or answers a tri-fold checkpoint.
---

# Tri-fold runner

You coordinate; the agents build. Keep your own context thin: you read the
ledger, the agents' short reports and `git` output, never source code. That
is what lets one session run a whole stage.

## Branches (owner decisions O15, O16)

- Every chunk is committed and pushed to the **`trifold`** branch. Cloudflare
  builds it at its own preview address, which is where the owner reviews.
- **`main` (booklister.org) changes only when the owner approves the last
  checkpoint, E (launch).** Checkpoints A to D are reviews on `trifold`:
  approving one starts the next stage and merges nothing (O16).
- The owner grants push permission for both in their first message. If this
  session's own instructions forbid pushing to `trifold` or `main` and the
  owner has not overridden that, stop and ask once.

## Commands

- `/trifold`: continue from the ledger, publishing each checkpoint's review
  page on the way, until every row left waits for the owner.
- `/trifold status`: summarize the ledger (done, next, waiting) in a few
  lines and stop.
- `/trifold <chunk>` (for example `/trifold 2.3`): run that one chunk only.
- `/trifold approve`, or an owner comment on a checkpoint page that approves:
  run "On approval" below, then continue.

## Before the first chunk of a session

1. **Get onto `trifold`, current with main**:
   ```bash
   git fetch origin main trifold
   git checkout trifold        # creates it from origin/trifold if needed
   git merge --ff-only origin/trifold
   git merge --no-edit origin/main
   ```
   If the merge of `main` conflicts, resolve it only when the resolution is
   obvious and mechanical (both sides added unrelated lines, or one side's
   change is plainly a superset). Otherwise `git merge --abort` and stop: tell
   the owner which files conflict and what each side changed. Push `trifold`
   after a successful merge.
2. `npm run check:bifold`. It must be 19/19 before anything changes. If it
   fails right after merging `main`, then `main` changed how the bifold looks
   (or the environment drifted; the check prints a Chromium warning for
   that). Stop and tell the owner: the baseline is theirs to regenerate
   (`tools/trifold-check/README.md`).
3. Read the ledger in `docs/trifold/PLAN.md`. The next chunk is the first
   row that is not `done`, passing over checkpoints C to F once they are
   `waiting` (they publish and the build carries on) and rows whose `needs:`
   is not met yet. **Checkpoint E, the launch, never stops round two**
   (stages 9 to 11), and round two never holds the launch: when the owner
   says "launch", finish or park the current row and run "On approval" for E.
   When only waiting rows are left, stop and list what each one waits for.
4. In round two, ask the owner once, in one message, for whatever the rows'
   `needs:` name, then carry on with the rows that need nothing.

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
   `blocked: <one line>`, commit nothing else, and stop with a short summary
   for the owner.
4. **Commit.** Check `git status`: only files the chunk should touch, and
   nothing from `tools/trifold-check/out/` (it is gitignored). Update the
   chunk's ledger row to `done` with a one-line note (what changed, any
   decision IDs). Commit everything in one commit:
   `Tri-fold <id>: <chunk title>`, with a body of two to four lines taken
   from the reports, ending with the attribution lines this session's
   instructions give for commits. No model names in the message. Push to
   **`trifold`** (retry network errors up to 4 times with backoff). Find a
   past chunk's commit later with `git log --grep "Tri-fold <id>:"`.
5. Go to the next row. At a checkpoint row, follow "Checkpoints" below.

## Checkpoints

F and G are round two's (PLAN.md). The first five, from owner decision O14: A, B and D follow the last chunk of stages 2,
4 and 7; C is the owner's print test after 5.1; E is launch.

1. Make sure the verifier ran with `checkpoint: <name>` and saved
   screenshots to `tools/trifold-check/out/review/`.
2. Publish a review page with the Artifact tool (run its quickstart first;
   keep the page plain and scannable). Contents, in order:
   - one paragraph: what the owner is looking at and what to judge
   - where to try it: the `trifold` branch's Cloudflare preview
     (`trifold.<project>.pages.dev`; the format switch is on there by
     default, and the preview chip's Tri-fold switch turns it off and on;
     booklister.org will not have it until approval)
   - the screenshots, as published files next to the page
   - every `DECISIONS.md` "Agent decisions" row added since the last
     checkpoint, each with its reason
   - the owner decisions this stage implemented, by ID
   - what approving does: for A to D, starts the next stage on `trifold`
     and merges nothing; for E, merges the whole tri-fold into main, so it
     reaches booklister.org
   - how to answer: comment "approved", or describe what to change
   For checkpoint C, the page is the print kit from 5.1 (the PDFs as
   files, and the checklist) instead, and approving it merges nothing new.
3. Set the checkpoint's ledger row to `waiting`, with the page's link in its
   note, commit and push to `trifold`. Tell the owner in two or three lines,
   with the link. Carry on with the next row that does not need the answer,
   and turn any comment that arrives later into change rows.

## On approval

1. Set the checkpoint row to `approved <date>`, mark the agent decisions
   shown on the page as reviewed (in DECISIONS.md), commit and push to
   `trifold`.
For checkpoints A to D, stop after step 1: say in one line that the next
stage is starting, and continue. Steps 2 to 5 run only for checkpoint E.

2. **Merge into main**:
   ```bash
   git fetch origin main
   git checkout main && git merge --ff-only origin/main
   git merge --no-ff --no-edit trifold -m "Tri-fold: merge checkpoint <name>"
   ```
   Conflicts follow the same rule as at session start: resolve only the
   obvious, otherwise abort and tell the owner.
3. **Prove main before pushing it**: `npm run lint`, `npm run test`,
   `npm run stamp -- --check`, `npm run check:bifold` (19/19),
   `npm run check:trifold`. If anything fails, do not push main: reset it
   (`git reset --hard origin/main`), go back to `trifold`, add a row
   `<checkpoint>.merge` describing the failure, and run it as a chunk.
4. Push `main`. Then `git checkout trifold && git merge --ff-only main` (or a
   plain merge if `trifold` moved) and push `trifold`, so the two start the
   next stage level.
5. Tell the owner in one line that the stage is on main, and continue.

**Requested changes** instead of approval: add rows `<checkpoint>.1`,
`<checkpoint>.2`... right after the checkpoint row, one per change, each with
a sentence saying what the owner asked for (quote them). Record any new owner
decision in DECISIONS.md and SPEC.md. Run those rows as chunks; the
implementer reads the change from the ledger note. Then republish the same
page and wait again. Nothing merges to main until approval.

**Unclear answer**: ask one specific question in a page comment reply and
wait.

## Keeping cost down

- Don't read code, diffs or screenshots yourself; the agents do, and report
  in 15 lines.
- Don't re-run checks the verifier just ran (the main checks after a merge
  are the exception: they test a different tree).
- Never ask the owner something `DECISIONS.md` ("When the spec is silent")
  lets an agent decide.
- If this session's context is summarized, re-read the ledger: it is the
  memory, not the conversation.
