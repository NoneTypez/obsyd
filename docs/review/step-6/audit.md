# Step 6: technical audit of the OBSYD interface reference

Method: two read-only passes. Pass 1 measured the `normal` state of each main screen (EN and RU, 1440x900 and 1200x800). Pass 2 covered all 400 registry entries x EN/RU x 2 viewports (1600 loads), 187 overlays with a keyboard replay (561 loads), and reduced motion. Findings were verified in the browser; false positives are listed at the end.

## Audit Health Score

| # | Dimension | Score | Key finding |
|---|-----------|-------|-------------|
| 1 | Accessibility | 2/4 | Modals did not trap focus; focus was lost after every close and re-render; control borders 1.2-1.7:1 |
| 2 | Performance | 4/4 | Transform and opacity only; no `backdrop-filter`, `filter` or `will-change`; 79 KB of local fonts |
| 3 | Theming | 3/4 | No colour or px literal outside `tokens.css`; no 3:1 control-border token |
| 4 | Responsive | 3/4 | Sideways clipping at 1200x800 in several tables; truncated text without a full-text path |
| 5 | Implementation integrity | 3/4 | Detector `[]`; focus lost on re-render |
| | **Total** | **15/20** | Good |

## Findings and what was done

| # | Pri | Finding | Status |
|---|-----|---------|--------|
| 1 | P1 | No focus trap in 444 modal loads | Fixed: Tab and Shift+Tab wrap inside the open modal (`app.js`); tested in `tools/p2/a11y.mjs` |
| 2 | P1 | Control borders (input, checkbox, radio, switch) 1.2-1.7:1 | Fixed: new token `--control-border` (3.1:1 on raised surfaces), decided by the owner |
| 3 | P1 | Focus goes to the body after closing an overlay or any in-page change | Fixed: focus returns to the opener, a re-render keeps focus on the same control |
| 4 | P2 | Edit mode dims content to 2.5-3.0:1 | Fixed: dimming 0.85 (4.5:1) |
| 5 | P2 | Failed pill and danger button text 3.9-4.3:1 | Fixed: `--negative-text` for text on soft fills (4.7:1) |
| 6 | P2 | First focus targets a disabled field | Fixed |
| 7 | P2 | Toast takes focus | Fixed |
| 8 | P2 | Chart has no text alternative | Fixed: `role=img` with a text summary. Not done: keyboard stepping through points |
| 9 | P2 | Loading screens have no busy state | Fixed: `aria-busy` and an announced "Loading" |
| 10 | P2 | Secret timer bar is the only time cue under reduced motion | Fixed: the bar is hidden under reduced motion; the text remains |
| 11 | P2 | Unnamed groups nav, selection toolbar, balance popover | Fixed. Not done: unnamed radiogroup in two dialogs |
| 12 | P2 | Checkbox target 20x21 px | Fixed: 32 px |
| 13 | P2 | Menus and tabs have roles but no arrow keys | Fixed: arrows, Home and End |
| 14 | P2 | Settings > Networks key column clips at 1200x800 | Fixed |
| 15 | P2 | Withdrawal receipt truncates the full address | Fixed: wraps |
| 16 | P3 | Truncated text without a title | Fixed generically: any truncated `.ellipsis` or clamped text gets its full text as a title |
| 17 | P3 | Heading order h1 to h3 | Fixed: h2 |
| 18 | P3 | Tables without captions, empty header cells | Not done |
| 19 | P3 | Meters are not progressbars | Fixed: `role=progressbar` with value |
| 20 | P3 | Meter fill start 2.95:1 | Fixed |

Also found by the new `check.mjs` rule (content clipped sideways by a container) and fixed: Profiles (value column and row menu), Wallets, Projects, Plugins, Settings > Networks and the dashboard at 1200x800.

## Not findings

- Theming literals: none outside `tokens.css`. Remaining literals are motion and opacity values (`opacity: 0.55` was raised to 0.85), gradient stops and `100vh`.
- Colour-only state: every status dot, meter end-stop and coloured count has an adjacent word or icon.
- False positives dismissed: contrast 1.00 on a bar at opacity 0, the switch "on" fill (pseudo-element), empty password-strength segments, the drain track, disabled-button text (exempt), `scrollHeight` artefacts on cards with an inner scroller.
