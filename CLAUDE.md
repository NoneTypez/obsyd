# CLAUDE.md — obsyd

OBSYD is a desktop application (macOS, Windows) for crypto wallet bookkeeping and airdrop farming: it stores keys, signs transactions and runs plugins per project. Tauri 2 (Rust core) + React/TypeScript + a Node sidecar.

## Source of truth
**`/Users/vladislavtitov/OBSYD-Vault`** holds every decision, requirement, plan and design (written in Russian). Start from `00-README.md` (the index) and `Handoff.md` (where we are and the next step); then read the vault's working-rules note and today's diary entry (the diary folder has one file per date, `YYYY-MM-DD.md`; create today's from the day template if it is missing). If the code and the vault disagree, fix whichever is outdated in the same change. Talk to the owner in Russian.

## Order of work
1. Plan mode: write the plan and wait for the owner's confirmation.
2. One task from the vault's stage plan (the plan folder, file 01) per session; ideas outside the plan go to its open-questions file (02).
3. TDD: red, then green. UI text only from the string catalog (`apps/desktop/src/core/i18n/strings.json`, a verbatim copy from the design folder), colors and sizes only from `apps/desktop/src/ui/tokens.css`. Do not reformat those two files, `fonts.css` or `states.json`: they are copies of the frozen reference and are excluded from Biome.
4. Verification: `pnpm check` is green; screenshots at 1440×900 (EN and RU) are compared with the reference.
5. At the end: session journal, diary, handoff; a new decision gets an ADR.

## Commands
`pnpm install` · `pnpm dev` (the UI in a browser with the stub core) · `pnpm check` (before every commit) · `pnpm test` · `pnpm build`.
`pnpm check` runs Biome (also the 50-line function limit), `tsc -b`, `check:tokens` (no literal colors or sizes outside `apps/desktop/src/ui/tokens.css`), `check:size` (file limits), `check:secrets`, `check:deps` (dependency-cruiser module boundaries) and Vitest; each `check:*` can be run on its own.
Screenshots: `pnpm screenshot <screen> --state <state> [--overlay o] [--tab t] [--lang en|ru|both] [--size 1200x800]` builds the app in the `stub` mode (the stub core, no Rust), opens it in Chrome at 1440x900 and writes `screenshots/current/<name>__<lang>.png`, the same file name as the reference; `--name <state name>` picks a record directly, and an ambiguous request lists the candidates. `pnpm screenshot:compare` (same arguments, 1440x900 only) puts the reference and the current shot side by side in `screenshots/compare/`; it needs `OBSYD_REFERENCE_DIR`, the folder with the reference screenshots from the vault design folder (already set for this repo in the untracked `.claude/settings.local.json`; in a plain shell `export` it). The list of states is `apps/desktop/src/core/stub/states.json`, a verbatim copy of the reference list: a new state is a new record.
The shell (`apps/desktop/src/app`): `Rail` (nine sections, Radix tooltip after the `--dur-delay` token), `StatusBar`, `Shell` and hash routes in `router.tsx`; every section is a stub page until its module task. In the stub core the reference screen name picks the start section (`initialRoute`), and `overlay=rail-tip` holds the Runs tooltip open. Rail counters and the connection indicator come from the `shell` contract. `tools/e2e` drives the shell in Chrome (Tab/Enter, 1200x800 without scrollbars).
Form controls live in `apps/desktop/src/ui` (`Button`, `TextField`, `PasswordField`, `SecretField`, `Textarea`, `Select`, `Checkbox`, `RadioGroup`/`Radio`, `Switch`, `Field`): an icon-only `Button`, a bare `Checkbox` and a `RadioGroup` need their accessible name or `name` by their types (`@ts-expect-error` tests keep that). The stub core also serves two dev-only pages (not in the production build): the reference `kit` board at `/dashboard` when `?screen=kit`, and `#/dev/components` with every control. In test files the 50-line function limit is 150 (a `describe` is a container).
The core database (`apps/desktop/src-tauri/src/db`): SQLCipher through `rusqlite`; `obsyd.db` and the key file `vault.keys` live in the application data folder. The vault derives the database key and opens the store on unlock, closes it on lock (ADR 0026 in the vault). Migrations are numbered files `db/migrations/NNNN_name.sql` plus a line in `db/migrate.rs`; an applied migration is never edited, a change is a new one. SQL and `rusqlite` stay inside `db` (`tests/architecture.rs`); repositories return typed errors (`DbError`, `Violation`) without SQL text or values. Integration tests share `tests/common` (scratch folder with a unique name, the stock SQLite reader).
The stub core (`apps/desktop/src/core`, `useService`) is on in `pnpm dev` and in the `stub` build mode only; the production build does not contain it.
Coming with later tasks: `pnpm tauri dev` and `pnpm tauri build` (T00b), which also adds the Rust checks to `pnpm check`.
CI (`.github/workflows/ci.yml`): every pull request and every push to `main` runs `pnpm install --frozen-lockfile` and `pnpm check` on `macos-latest` and `windows-latest` (Rust 1.98, Node and pnpm from `.nvmrc` and `packageManager`; actions are pinned by commit SHA, no secrets). Windows rules for code: LF line endings (`.gitattributes`), build paths with `path.join` and never split them on `/`, start `pnpm` through a shell on `win32`, and keep SQLCipher's OpenSSL on the native Strawberry Perl (`OPENSSL_SRC_PERL`). A green Windows run is read with `gh run view`, never assumed.
Toolchain: Node 26.13.1 (`.nvmrc`), pnpm 12.18.0; every dependency version is pinned exactly (no `^`, no `~`).

## Hard rules
- **Secrets** (keys, seed phrases, exchange API secrets) live only in the Rust core. They never reach the frontend, the sidecar, plugins, logs or the vault. There are no real addresses or keys anywhere.
- **Unattended runs** only with a permission and limits (max $, actions, deadline).
- **A shared exchange address** for several wallets is never substituted.
- **The stack and the security model** do not change without a new ADR and the owner's consent.
- **Module boundaries:** modules do not import each other; the UI does not import the sidecar. Enforced by dependency-cruiser (`check:deps`, rules in `.dependency-cruiser.cjs`).
- **Sizes:** a TS file ≤ 300 lines, a component (`.tsx`) file ≤ 150, a function ≤ 50, a Rust file ≤ 400 (`check:size` and Biome).
- **Money** is integer raw values (BigInt), never float; numbers, money, token amounts and dates go through `core/format.ts` (`formatTokenAmount` keeps every digit).
- **Text** reaches the screen only through `useT()` from `core/i18n` (`t(key, vars)`, `plural(key, count, vars)`); a missing key throws in dev and tests. The language switches at runtime through `useLanguage()` (only the settings screen calls it).
- **Git:** branch `feat/<ID>-short`, Conventional Commits in English, pull requests in English with "reference / now" screenshots. Everything on GitHub is English only. Nothing is merged to `main` without the owner's explicit go-ahead given in chat.

Detailed rules: the architecture and rules notes in the vault's product folder (files 04 and 05).
