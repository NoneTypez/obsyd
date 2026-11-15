---
target: OBSYD prototype, all modules
total_score: 28
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 4
target_identity: "file:/Users/vladislavtitov/TypeScript/obsyd/prototype/index.html"
target_fingerprint: "sha256:6f505142a1f3f4aa5a608880995966ad2096a5e5850b14f95319ce1ef8a27f80"
target_path: /Users/vladislavtitov/TypeScript/obsyd/prototype/index.html
timestamp: 2026-11-15T19-07-24Z
slug: prototype-index-html
---
# Step 6: critique of the OBSYD interface reference

Method: dual-agent (A: design review · B: detector and browser evidence), both read-only and isolated from each other. The synthesis below was checked against the renders for the findings marked "verified".

Target: `prototype/index.html`, all 10 modules, EN and RU, 1440x900 and 1200x800. Mode: Operate.

## Design Health Score (A, Nielsen, 0-4)

| # | Heuristic | Score | Key issue |
|---|-----------|-------|-----------|
| 1 | Visibility of system status | 3 | Offline states keep a green "Connected" indicator; the limit-reached state is weak in the meter |
| 2 | Match with the real world | 3 | RU slips ("Упал", "Не начаты 32 цели"); two "actions" counters with different bases |
| 3 | User control and freedom | 3 | Profile deletion has no typed confirmation |
| 4 | Consistency and standards | 2 | Blue means five things; header geometry shifts between modules; three status idioms |
| 5 | Error prevention | 3 | Truncated recipient addresses; run-start confirmation hides the limits |
| 6 | Recognition rather than recall | 3 | Icon-only edit/trash pairs; truncated addresses |
| 7 | Flexibility and efficiency | 2 | No sortable headers outside the log; 49 px rows for 100+ wallets |
| 8 | Aesthetic and minimalist design | 3 | Half-empty cards and half-cut rows on the dashboard |
| 9 | Error recovery | 3 | "Retry failed" is the primary action after a limit stop |
| 10 | Help and documentation | 3 | Nothing explains "Planned actions" versus "Actions" |
| | **Total** | **28/40** | Good |

## Design specificity

Specific in content and flows (amber end-stop on every limit meter, typed-count confirmations, dry-run → preview → queue, secrets that hide again, plugin permission page, dry voice); generic in the surface layer (16 px card, grey table, blue pill and bar, four-up dashboard). The stated signature move, the wash bleed, is barely visible: selected rows only get a checkbox.

## Deterministic evidence (B)

- `impeccable detect`: exit 0, `[]`.
- Contrast: no real element below 4.5:1 (lowest 4.78 for the red pill, 5.15 for the neutral pill). A selection bar at opacity 0 gave 1.00 as a false positive.
- Targets: none under 32 px (smallest exactly 32). Font: none under 11 px. Missing accessible names: 0. No page scroll or horizontal scroll in 36 runs. Focus ring visible on every focusable element.
- Truncation at 1200x800: log, event message, 4 rows EN and 2 rows RU. The dashboard "Recent log" 2-line clamp cuts one line.
- Reduced motion: transitions drop to 0, but `pulse` and `spin` stay attached as infinite animations (0.01 ms) because `animation-iteration-count` is not reset in `base.css`.
- Not covered: states other than `normal` of each main screen, overlays, settings tabs.
- `check.mjs` tests only document-level overflow, so it misses the inner clipping in finding 1.

## Findings

Type T = technical fix (no visible design change), D = visible design decision.

| # | Sev | Type | Finding | Modules |
|---|-----|------|---------|---------|
| 1 | P1 | T | **Clipping at 1200x800 (verified).** Profiles: the Value column and the row menu are cut at the card edge. Dashboard: the Total balance footer overprints the chart, the Current work limit line is clipped, the "Runs with errors" tile is dropped. Settings > Networks RU: status, RPC URL and provider clipped | 1, 2, 9 (check 3, 4, 8) |
| 2 | P1 | D | **Blue ink is overloaded.** It marks buttons, progress fills, Active/Running pills, the Main badge, avatar initials, the chart line and the Requests pill; the contract says actions only | 1, 2, 4, 5, 6, 7 |
| 3 | P1 | D | **The highest-stakes dialogs do not restate the limits or the cost.** The run permission dialog shows only the target count; the batch dialog names no amount and ignores the one failed dry-run item; trigger and dialog use different verbs | 3, 4, 6 |
| 4 | P1 | D | **Recipient and deposit addresses are truncated where they are verified.** Send confirmation and withdrawal show `0x3f9d…2c18`; the exchange addresses demo maps `Farm 018 · ATOM` to a "Farm 007 deposit" account | 3, 4 |
| 5 | P2 | T | **Offline contradicts the connectivity indicator (verified).** `offline` states do not set `net=off`: the banner says the sources are unreachable while the status bar says "Connected" | all modules with `offline` |
| 6 | P2 | D | **Limit reached is weak in the meter**, and "Retry failed" is the primary action after a limit stop; "Run the rest" (new limits) is secondary | 6 |
| 7 | P2 | D | **Run counters mix two bases** ("Planned actions 62 of 100" against "Actions 73 of 150"); Failed is not emphasised | 6, 1 |
| 8 | P2 | D | **Header geometry shifts**: the title and the primary button move about 13 px between list and detail screens, the card top between 62 and 98 px | all |
| 9 | P2 | D | **Status vocabulary and banner tints**: dot+word, pill and plain text for the same kind of state; amber used for non-limit states; saturated amber/red banner fills turn brown on grey | 1, 3, 4, 6, 8, 9 |
| 10 | P2 | D | **Tables are not built for hundreds of rows**: no sort except the log, 49 px rows, dead gaps between numeric columns, no wash on selected rows | 2, 3, 4, 5, 8 |
| 11 | P2 | D | **Dashboard composition**: half-empty Statistics and Current work, half-cut rows at the bottom of Top wallets, Project progress and Recent log; "Runs with errors" is a small tile | 1 |
| 12 | P2 | T | **Long content collides**: wallets long RU (profile runs into value), dashboard long RU (Top wallets loses the value column, status pill cut), log long (ellipsis hides the plugin suffix of the run name) | 1, 3, 5, 8 |
| 13 | P2 | T | **Reduced motion**: infinite `pulse`/`spin` stay attached; set `animation-iteration-count: 1` in the reduce block | base.css |
| 14 | P3 | T | Log 1200x800: the event message truncates (4 rows EN, 2 RU); the dashboard recent-log warning line is clipped | 8, 1 |
| 15 | P3 | T | RU copy: "Упал / Упали / Запуск упал" is slang; "Не начаты 32 цели" is ungrammatical | RU strings |
| 16 | P3 | D | Secret and key dialogs: Close is primary and Copy secondary; the 24 s timer has no drain bar and no live region | 3, 9 |
| 17 | P3 | T | `profiles` empty state still shows group counts 52, 20, 14... next to "No profiles yet"; empty and error blocks are placed differently between modules; Settings > General is one row in a large card | 2, 9 |
| 18 | P3 | D | Profile deletion has no typed confirmation and does not say how many stored passwords or tokens go with it | 2 |

## Persona red flags

- **Alex (keyboard power user):** no visible shortcut or keyboard model for selection, sort and filter; copy and edit are per-row icons behind "…"; 8-14 rows per screen for 100+ wallets; the primary button moves between list and detail.
- **Sam (accessibility):** many 11-12 px labels; truncated values have no accessible full text; the 24 s secret timer is visual only; the status dot and the limit end-stop are colour only. Measured contrast and focus pass.

## Open questions from the review

1. If every progress bar were a quiet grey wash and blue marked only buttons, would the dashboard still read as OBSYD?
2. Why does the run-start confirmation not show the limits the product promises?
3. Are 49 px rows and 11 px labels right for a user with hundreds of wallets?
4. Is the wash bleed still part of the design, or should the contract name the amber end-stop as the signature?
5. What single sentence does the first viewport answer: "all good" or "something needs you"?
