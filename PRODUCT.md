# Product

<!-- impeccable:product-schema 1 -->

Source of truth: the OBSYD vault (`~/OBSYD-Vault`, product documents 01–06, ADR 0004–0015). This file records confirmed product facts only; open decisions are marked as such.

## Platform

web

(Desktop app: Tauri 2 webview on macOS and Windows, ADR 0010/0011. The design language is the app's own, not native OS chrome.)

## Stack

- Prototype (P2 reference): plain static HTML/CSS/JS, no bundler, no runtime dependencies except locally hosted open-source fonts.
- Product: Tauri 2 + React + TypeScript, CSS Modules over CSS variables (`tokens.css`), Radix UI primitives, TanStack Table with virtualization (ADR 0011, 0012). Token names are semantic, not color-named, so a light theme can be added later without rewriting components.

## Users

- **v1: the author** — one operator running about 50 profiles and 100+ wallets across six networks (EVM, BTC, SOL, ATOM, TON, SUI), aiming for hundreds and thousands. Long sessions at a desk, one or two screens; 2–3 runs go in the background while they check statuses; often in the evening in a dark room.
- **Architecture target: any user who installs it locally.** There is no server, no account, no telemetry; all data and keys stay on the user's machine.
- Job: see totals and progress at a glance, launch a project run on many profiles or wallets with hard limits, read the run log, manage profiles/wallets/proxies/accounts/plugins, and work with exchanges (mass sell, send to own deposit addresses).

## Product Purpose

OBSYD is a desktop app for airdrop farming and crypto-wallet bookkeeping. It stores keys, signs transactions one by one or in batches, runs user-written plugins per airdrop project across hundreds of profiles and wallets, works with eight exchanges, and keeps a log of everything done. Success: an operator opens it, sees the state in seconds, starts a bounded run, leaves, and trusts the log and the limits.

## Positioning

A local vault, not a service: keys and signing live only in the Rust core on the user's machine; no server and no accounts. Mass work happens only under a permission with hard limits (max spend, max actions, deadline), and no run exists without limits. Every wallet has its own exchange deposit address, never a shared one, so no sybil links. A neighbor built on cloud accounts or read-only tracking cannot truthfully claim these three.

## Operating Context

- Window opens maximized; minimum 1200×800, reference canvas 1440×900; dark theme only in v1; languages EN (default) and RU; page never scrolls, cards scroll themselves.
- Data sources: public RPC/APIs by default, replaceable per network in settings; offline shows the last saved data with timestamps; a connectivity indicator sits bottom-right (green "Connected", amber "Partial", red "Not connected").
- Master password is mandatory; a recovery key `OBSYD-XXXX-…` is shown once; encrypted backup is a v1 feature. Auto-lock does not interrupt a running run but blocks starting a new one.
- Batches: preview → dry-run → queue with per-operation status, cancel, resume. Runs: project, targets, plugin, limits, one confirmation.
- Plugins are user-written TypeScript run in an isolated process; they never see keys or secrets. A per-profile persistent browser profile with the profile's proxy exists for plugin browser steps.

## Capabilities and Constraints

In scope for v1 (the v1 scope document of the vault): vault and master password (S1), recovery key (S2), encrypted backup (S3), key generation single/batch in six networks (S4), .txt key import with accepted/rejected report (S5); profiles and groups (P1), profile accounts (P2), proxies (P3), wallets with one wallet per (profile, network) plus an unassigned pool (P4), custom EVM networks (P5); data sources (D1), token balances (D2), transaction history (D3), rates and $ totals per wallet/profile/network/total (D4), connectivity indicator and offline mode (D5); single signing (R1), batches (R2), permissioned runs with limits (R3), run log with retry of failed items (R4), plugins (R5), plugin browser (B1), system notifications (R6); eight exchanges — Binance, Bybit, KuCoin, Gate, MEXC, OKX, BingX, HTX (E1), custom exchange adapter via SDK (E2), subaccounts and per-wallet deposit addresses (E3), deposit/withdraw (E4), minimal spot trading and mass sell (E5); projects with checklist and per-profile progress (J1), volumes and fees (J2), notes (J3); dashboard (O1, decision 0016): total balance in $, a portfolio-value-over-time chart with network selector (D6, titled "value change", not PnL), top wallets, quotes of assets held in wallets (D7), open futures positions block (shown only when positions exist; drawn in the reference, built after v1), current work progress (active runs, or a "To Do" panel of unfinished project tasks when no run is active), audit log (O2), settings (O3), CSV export (O4), EN+RU (O5), window and theme (O6).

Explicitly **not** in v1 (must not appear in the interface): candlestick chart, order book, chart drawing, real PnL with entry price (the dashboard chart is portfolio value over time and must not be labelled PnL), activity charts, gas widget, futures trading and a user-editable watchlist (the dashboard futures block is a read-only display that exists in the reference but is built after v1), accent-color or light-theme switching, Excel export, Telegram bot or Telegram notifications, auto-update, any server/accounts/telemetry, auto-creation of exchange subaccounts, anti-detect browser, Research module.

Terminology (see glossary): profile, profile group, wallet, pool, network (`chain_key`), vault, master password, recovery key, secret (3 classes), core, sidecar, adapter, exchange account (main/sub), subaccount, deposit address, project, task, plugin, run, run item, limits, run permission, batch, dry-run, preview, log, reference.

Undecided (do not invent; label as demo values when shown): default auto-lock timeout, default per-run spend ceiling, backup file format, whether a second factor (Touch ID / Windows Hello) confirms run permission, browser-profile encryption (cookies/sessions are not covered by vault encryption, ADR 0015), final licence terms for network and exchange logos.

## Brand Commitments

- Name: **OBSYD**, always capitals, no dots or hyphens, in text and UI; `obsyd` lowercase in code and packages (ADR 0013). Recovery key prefix `OBSYD-`.
- Voice: dry and precise, no jokes; short verbs, numbers and statuses; no emoji; errors say what happened and what to do.
- Logo and visual identity: the Hex symbol (a hexagonal S of two folded ribbons) with the Metal wordmark, defined in P2 and recorded in `docs/BRAND.md`; colours follow the Ink Wash palette. The old vyre/lynx look is an anti-reference, not a base.
- Network and exchange marks: real logos, one set, with source and licence recorded per logo (decision of 2026-11-13).

## Evidence on Hand

- No real production data or real addresses in any artifact: all demo data is fictional.
- Old interface screenshots (vyre, 9 files) exist only as an anti-reference and as a hint of what data should be visible: the legacy folder of the vault (vyre sources, `docs/design/screens/`).
- No mood board exists (the vault design mood-board folder is absent). No customer, benchmark or pricing claims exist; none may be invented.

## Product Principles

1. **Core before breadth.** A module is not started until the previous one meets its done-criteria; scope changes only by a new decision.
2. **Secrets never reach the interface.** Class-1 secrets (private keys, seeds, exchange API secrets) are readable only by the core; the UI shows them only after re-entering the password.
3. **Limits are mandatory.** Nothing runs unattended without spend, action and time limits, and the user always sees consumption against them.
4. **Every action is traceable.** Each run action and each sensitive action lands in a log the operator can read and export.
5. **Data is local and honest about age.** Last known values are shown with timestamps when sources are unreachable; a shared exchange address is never silently substituted.

## Accessibility & Inclusion

- Keyboard-operable everywhere, visible focus, contrast at least WCAG AA, icon buttons have labels, targets at least 32 px, `prefers-reduced-motion` respected.
- State is never conveyed by color alone (connectivity indicator = color + word).
- All text from a message catalog, EN and RU in parity; plurals via `Intl.PluralRules`; numbers and dates through one `Intl`-based formatter; money as integer raw amounts, never floats.
