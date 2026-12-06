# Working process

In short: **one task, one issue, one branch, one pull request.** Nothing reaches `main` directly.

## Language
**Everything on GitHub is written in English, with no Russian:** issues, pull request titles and descriptions, comments, commit messages, labels, milestones, templates and the repository documents. Conversation with the owner and the note vault stay in Russian. Russian appears in the repository only in two places. The first is product content: the RU interface strings in `prototype/strings.js` and the Russian text visible in screenshots. The second, since 2026-12-06 at the owner's request, is the showcase for people: `README.md`, `docs/INSTALL.md` and release notes are bilingual, English first and the same text in Russian below.

## Issues
- Any work starts with an issue: what to do, done criteria, links to screens and ADRs. Template: `.github/ISSUE_TEMPLATE/task.md`.
- An idea or a question outside the plan is also an issue (label `question`), not an edit made on the way.
- Product decisions that are not in the source of truth are not invented: in issues and pull requests they are marked `demo assumption` and wait for the author's answer.

## Branches
- `main` is the accepted state. The branch is protected by agreement: changes go through pull requests only.
- A working branch per task: `feat/<short>`, `fix/<short>`, `chore/<short>`, `docs/<short>`.

## Commits
[Conventional Commits](https://www.conventionalcommits.org/), messages in English: `feat(prototype): add plugins module`, `fix(ui): ...`, `docs: ...`, `chore(tools): ...`. The scope is the module or area. No "checkpoint" or "continue".

## Pull request
- One pull request per task, with `Closes #N` in the description. The description is in English and follows the template: what was done, how it was checked, screenshots, demo assumptions, questions for the author.
- Merge is **squash**, and only after an explicit "merge it" from the repository owner. The branch is deleted on merge.
- Required checks for a pull request that changes the prototype: `node check.mjs` ("all checks passed"), `node interact.mjs`, `impeccable detect` returns `[]`, and a review of the EN and RU screenshots.

## How to follow the work
1. **Issues** (`gh issue list` or the Issues tab) show what is planned and in progress; the milestone `P2 - interface reference` shows overall progress.
2. **Pull requests**: every finished part arrives as a pull request with a description, screenshots and a checklist. Comments and approvals are written in the pull request.
3. **README, the Status table** is updated together with module merges.

## Versions and releases
SemVer, `0.x.y` before 1.0. Tags `vX.Y.Z` are created after a merge. The P2 prototype is not versioned separately: it is frozen as a snapshot after the word "approved".

## Security
- The repository is private. Keys, seed phrases, API secrets, real addresses and accounts are never committed; demo data is fictional, with IPs from RFC 5737.
- Third-party dependencies are added only by a decision (ADR); the prototype has no runtime dependencies.
