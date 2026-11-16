# OBSYD

A local desktop application for airdrop farming and crypto wallet bookkeeping: key vault, transaction signing (one by one and in batches), runs of user-written plugins per project across hundreds of profiles, eight exchanges, and a log of everything done. No server, no accounts, no telemetry: all data and keys stay on the user's machine.

> The repository is **private**. All data in the repository is fictional: there are no real addresses, keys or accounts here, and there must never be any.

Product description: [`PRODUCT.md`](PRODUCT.md). How we work (branches, pull requests, issues): [`docs/PROCESS.md`](docs/PROCESS.md).

## Status

Stage **P2, the interface reference**, is finished and frozen: a clickable HTML prototype of every screen and state (the "Ink Wash" direction, dark theme, EN and RU), approved by the author on 2026-11-16. The reference is the frozen snapshot of `prototype/` at commit `a6eb97a`; the live prototype changes only through a new freeze. There is no application code yet; the next stage is P3a (the plan), then task T00.

| Prototype module | Status |
|---|---|
| 0 Shell, sign-in, vault | accepted |
| 1 Dashboard | accepted |
| 2 Profiles | accepted |
| 3 Wallets and batch | accepted |
| 4 Exchanges | accepted |
| 5 Projects | accepted |
| 6 Runs | accepted |
| 7 Plugins | accepted |
| 8 Log | accepted |
| 9 Settings | accepted |
| Critique, audit, polish | done |
| `DESIGN.md` | done |
| Freeze | done 2026-11-16 (snapshot kept in the author's vault) |

The current state of the work is in [Issues](../../issues) and [Pull requests](../../pulls).

## How to view the prototype

The prototype is static HTML/CSS/JS with no build step. Open the file in a browser:

```sh
open prototype/index.html                       # index of all screens and states
open "prototype/index.html?screen=dashboard"    # one screen
open "prototype/index.html?screen=plugin&target=claim&lang=ru"
```

URL parameters: `screen`, `state`, `overlay`, `lang` (`en`|`ru`), `tab`, `group`, `target`, `step`, `sort` and others, see [`docs/PROTOTYPE.md`](docs/PROTOTYPE.md).

## Structure

```
PRODUCT.md            product facts
DESIGN.md             design system recorded from the prototype (sidecar: .impeccable/design.json)
prototype/            HTML interface reference (screens in prototype/screens/)
tools/p2/             prototype checks and screenshots (Playwright); not part of the product
.impeccable/surfaces/ visual direction contract
docs/                 process and prototype internals
.github/              pull request and issue templates
```

## Prototype checks

Requires Node.js 20+ and an installed Google Chrome.

```sh
cd tools/p2 && pnpm install          # once
node check.mjs                       # every screen x state x EN/RU x 2 window sizes
node interact.mjs                    # dashboard edit-mode test
node shoot.mjs --filter 7 --lang both  # module screenshots into .impeccable/review/shots (not in git)
```

Details and rules: [`docs/PROTOTYPE.md`](docs/PROTOTYPE.md).

## Where decisions come from

The source of truth for the product and its decisions (ADRs) is the author's local note vault (Obsidian); it is not part of the repository. Anything that reached the code without being recorded there as a decision is marked in the pull request as a "demo assumption".

Fonts Manrope and JetBrains Mono are SIL OFL; network and exchange logos come from `@web3icons/core` (MIT). Attribution is on the About screen (module 9).
