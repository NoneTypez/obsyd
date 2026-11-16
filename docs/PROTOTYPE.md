# Interface prototype (P2): structure and rules

The prototype is the interface reference for the future implementation (Tauri 2 + React + TypeScript). It is static, has no bundler, and uses fictional data. Every screen exists in all required states and in two languages.

## `prototype/` files
| File | Role |
|---|---|
| `index.html` | loads everything; without parameters it shows an index of the registry entries |
| `tokens.css` | the **only** place for colour, size, shadow, layer and duration literals |
| `base.css`, `components.css`, `screens.css`, `<module>.css` | styles; `var(--...)` only |
| `strings.js` | the **only** place for texts; keys `module.element.state`, EN and RU in pairs |
| `format.js` | numbers, money (integer cents), dates, plurals (`Intl`) |
| `data.js` | fictional deterministic data |
| `icons.js` | one icon set, stroke `--icon-stroke` |
| `ui.js`, `layout.js` | shared markup builders (buttons, fields, dialogs, meters, ...) |
| `screens/<module>.js` | screens and overlays of a module |
| `registry.js` | the list of all screens x states x overlays |
| `app.js` | URL routing, shell, overlays, event delegation |

## URL contract
`?screen=&state=&overlay=&lang=&net=&freeze=` plus `network, period, target, tab, group, owner, step, ex, sort, by, run` (`run=<run id>` filters the log by one run; `by=<column key>` with `sort=asc|desc` sorts a table, an unknown or missing `by` falls back to the table's default sort). A new parameter is added in three places: `app.js` (`ctx`), `registry.js` (`urlFor`), `tools/p2/lib.mjs` (`urlFor`). For a screen with tabs or steps the registry entry name is extended in the `e.name` condition, otherwise screenshots overwrite each other.

## Table sorting
`u.sorter(c, spec)` in `ui.js` builds sortable headers (`th[aria-sort]` with a `.sortbtn` button, `data-keep` so focus survives the re-render) and sorts rows stably: numbers as numbers (money in cents, dates as timestamps), text with a natural, case-insensitive compare. `spec.def` is the default column and direction (the value column, descending, where a table has one). A new sortable table passes its getters in `spec.cols` and adds one registry entry.

## Screen transitions
A change of screen, card tab, wizard step or exchange (the key `screen|tab|step|ex`) makes the page header and body enter like a modal: `opacity` and a `--motion-shift` translate over `--dur-slow` with `--ease-out` (`.is-entering`, `@keyframes screen-in` in `components.css`, set in `render()` in `app.js`). Filters, sorting, selection, language, `state=` and overlays keep the key and do not animate; the first render and an open overlay skip it (an overlay is anchored to the settled layout). `prefers-reduced-motion` and `freeze` switch it off. There is no exit animation, as for modals.

## Selection
A checked row (`.col-check input:checked`) gets the ink wash (`--wash-bleed`) through CSS alone, so live checking works without script; row hover is a neutral lift (`--overlay-hover`).

## Code rules
- No `px`, `#hex` or `rgb()` outside `tokens.css`; a new size means a new token.
- Texts only from `strings.js`; plurals `key.one|few|many|other` (EN: one, other; RU: all four); building phrases from pieces is forbidden. Proper names live in `data.js`.
- Money is integer cents, formatted at render time (`f.usd`).
- Motion uses only `transform` and `opacity`; `prefers-reduced-motion` and `freeze` turn it off.
- A state is never conveyed by colour alone (word + icon); a dangerous action opens a confirmation dialog.
- Functional text at least 11 px, tap targets at least 32 px, AA contrast, visible focus, the page does not scroll (cards scroll themselves), no horizontal scrollbars at 1200x800.
- Forbidden: a coloured `border-left` thicker than 1 px, glow shadows, gradient text, emoji, nested cards.

## Tools (`tools/p2`)
- `node check.mjs [--filter text|module number]`: every state x EN/RU x 1440x900 and 1200x800: literals outside tokens, EN/RU pairs and plurals, document scroll, text overflow, font and target sizes, console errors.
- `node errcheck.mjs <screen> <state> [overlay] [lang]`: quick check of one state.
- `node interact.mjs`: dashboard edit-mode test.
- `node shoot.mjs [--filter ...] [--lang en|ru|both]`: 1440x900 screenshots into `.impeccable/review/shots/` (not in git).
- `node sheet.mjs <lang> <prefix,...> <out.png> <cols>`: a contact sheet from screenshots.

## How to add a module
Data (`data.js`) -> EN+RU strings (`strings.js`) -> screens (`screens/<module>.js`) -> styles (`<module>.css`) -> include in `index.html` -> entries in `registry.js` -> `errcheck` -> `check.mjs` -> `shoot` and review the screenshots (EN and RU) -> pull request.
