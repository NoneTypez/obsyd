# CLAUDE.md — obsyd

OBSYD is a desktop application (macOS, Windows) for crypto wallet bookkeeping and airdrop farming: it stores keys, signs transactions and runs plugins per project. Tauri 2 (Rust core) + React/TypeScript + a Node sidecar.

## Source of truth
**`/Users/vladislavtitov/OBSYD-Vault`** holds every decision, requirement, plan and design (written in Russian). Start from `00-README.md` (the index) and `Handoff.md` (where we are and the next step); then read the vault's working-rules note and today's diary entry (the diary folder has one file per date, `YYYY-MM-DD.md`; create today's from the day template if it is missing). If the code and the vault disagree, fix whichever is outdated in the same change. Talk to the owner in Russian.

## Order of work
1. Plan mode: write the plan and wait for the owner's confirmation.
2. One task from the vault's stage plan (the plan folder, file 01) per session; ideas outside the plan go to its open-questions file (02).
3. TDD: red, then green. UI text only from the design folder's `strings.json`, colors and sizes only from its `tokens.css`.
4. Verification: `pnpm check` is green; screenshots at 1440×900 (EN and RU) are compared with the reference.
5. At the end: session journal, diary, handoff; a new decision gets an ADR.

## Commands
`pnpm install` · `pnpm dev` (the UI in a browser; the stub core arrives in T00d) · `pnpm check` (before every commit) · `pnpm test` · `pnpm build`.
Coming with later tasks: `pnpm tauri dev` and `pnpm tauri build` (T00b), `pnpm screenshot <screen> --state <state> --lang en|ru` (T00d); T00b and T00c also extend `pnpm check` with dependency-cruiser, `check:size`, `check:tokens`, `check:secrets` and the Rust checks.
Toolchain: Node 26.13.1 (`.nvmrc`), pnpm 12.18.0; every dependency version is pinned exactly (no `^`, no `~`).

## Hard rules
- **Secrets** (keys, seed phrases, exchange API secrets) live only in the Rust core. They never reach the frontend, the sidecar, plugins, logs or the vault. There are no real addresses or keys anywhere.
- **Unattended runs** only with a permission and limits (max $, actions, deadline).
- **A shared exchange address** for several wallets is never substituted.
- **The stack and the security model** do not change without a new ADR and the owner's consent.
- **Module boundaries:** modules do not import each other; the UI does not import the sidecar. Enforced by dependency-cruiser (from T00c).
- **Sizes:** a TS file ≤ 300 lines, a component ≤ 150, a function ≤ 50, a Rust file ≤ 400.
- **Money** is integer raw values (BigInt), never float; numbers and dates go through `core/format.ts`.
- **Git:** branch `feat/<ID>-short`, Conventional Commits in English, pull requests in English with "reference / now" screenshots. Everything on GitHub is English only. Nothing is merged to `main` without the owner's explicit go-ahead given in chat.

Detailed rules: the architecture and rules notes in the vault's product folder (files 04 and 05).
