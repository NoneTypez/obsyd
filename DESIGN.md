---
name: OBSYD
description: A calm dark operator console in graded ink-wash grays, with one blue ink for what can be acted on and an amber end-stop for every limit.
colors:
  graphite-ground: "#1c1f24"
  slate-card: "#23272d"
  slate-card-lit: "#272c33"
  raised-slate: "#2a2f36"
  sunken-well: "#191c20"
  hover-slate: "#2e343b"
  scrim: "rgba(12, 14, 17, 0.62)"
  hairline: "#343a42"
  hairline-strong: "#444c56"
  card-top-edge: "#3d444d"
  control-edge: "#717b88"
  text-primary: "#dfe3e8"
  text-secondary: "#98a1ab"
  text-disabled: "#6a737e"
  ink-blue: "#7ea3ea"
  ink-blue-hover: "#93b2ee"
  ink-blue-pressed: "#6a91da"
  ink-blue-deep: "#4f73c4"
  on-ink: "#0d1626"
  ink-wash: "rgba(126, 163, 234, 0.16)"
  ink-wash-faint: "rgba(126, 163, 234, 0.03)"
  ink-soft: "rgba(126, 163, 234, 0.12)"
  focus-ring: "#a9c2f2"
  overlay-hover: "rgba(255, 255, 255, 0.06)"
  overlay-press: "rgba(0, 0, 0, 0.14)"
  caution-amber: "#d9ad5e"
  caution-soft: "rgba(217, 173, 94, 0.14)"
  caution-wash: "rgba(217, 173, 94, 0.07)"
  caution-line: "rgba(217, 173, 94, 0.42)"
  positive-green: "#6fbf94"
  positive-soft: "rgba(111, 191, 148, 0.14)"
  positive-wash: "rgba(111, 191, 148, 0.07)"
  positive-line: "rgba(111, 191, 148, 0.42)"
  negative-red: "#e08078"
  negative-text: "#ec9892"
  negative-soft: "rgba(224, 128, 120, 0.14)"
  negative-wash: "rgba(224, 128, 120, 0.07)"
  negative-line: "rgba(224, 128, 120, 0.42)"
  meter-fill-start: "#6a7381"
  meter-fill-end: "#9aa4b2"
  chart-line: "#b4bcc8"
  chart-grid: "#343a42"
typography:
  display:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "36px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  headline:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
    fontFeature: "tnum"
  title:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "18px"
    fontWeight: 700
    lineHeight: 1.2
    fontFeature: "tnum"
  body:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.45
    fontFeature: "tnum"
  body-lead:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.45
    fontFeature: "tnum"
  label:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.45
    fontFeature: "tnum"
  caption:
    fontFamily: "Manrope, system-ui, -apple-system, Segoe UI, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.45
    fontFeature: "tnum"
  mono:
    fontFamily: "JetBrains Mono, ui-monospace, SF Mono, Menlo, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.45
rounded:
  sm: "6px"
  md: "10px"
  lg: "16px"
  pill: "999px"
spacing:
  space-1: "4px"
  space-2: "8px"
  space-3: "12px"
  space-4: "16px"
  space-5: "20px"
  space-6: "24px"
  space-8: "32px"
  space-10: "40px"
  space-12: "48px"
components:
  button-primary:
    backgroundColor: "{colors.ink-blue}"
    textColor: "{colors.on-ink}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.ink-blue-hover}"
  button-primary-pressed:
    backgroundColor: "{colors.ink-blue-pressed}"
  button-secondary:
    backgroundColor: "{colors.slate-card}"
    textColor: "{colors.text-primary}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "36px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "36px"
  button-danger:
    backgroundColor: "{colors.negative-soft}"
    textColor: "{colors.negative-text}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "36px"
  button-disabled:
    backgroundColor: "{colors.raised-slate}"
    textColor: "{colors.text-disabled}"
  input:
    backgroundColor: "{colors.sunken-well}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "44px"
  card:
    backgroundColor: "{colors.slate-card}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.lg}"
    padding: "20px"
  dialog:
    backgroundColor: "{colors.slate-card}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.lg}"
    padding: "24px"
    width: "440px"
  menu:
    backgroundColor: "{colors.raised-slate}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "4px"
    width: "232px"
  toast:
    backgroundColor: "{colors.raised-slate}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "16px"
    width: "380px"
  pill:
    backgroundColor: "{colors.raised-slate}"
    textColor: "{colors.text-secondary}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    padding: "0 8px"
    height: "22px"
  rail-item:
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.md}"
    height: "48px"
    width: "64px"
  rail-badge:
    backgroundColor: "{colors.ink-blue}"
    textColor: "{colors.on-ink}"
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    height: "16px"
  meter:
    backgroundColor: "{colors.sunken-well}"
    rounded: "{rounded.pill}"
    height: "8px"
  meter-stop:
    backgroundColor: "{colors.caution-amber}"
    width: "2px"
  banner:
    backgroundColor: "{colors.caution-wash}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "12px 16px"
  table-head:
    backgroundColor: "{colors.slate-card}"
    textColor: "{colors.text-secondary}"
    typography: "{typography.caption}"
---

# Design System: OBSYD

## Overview

**Creative North Star: "The Ink Wash Console"**

OBSYD is a desktop operator console that reads like a sheet of sumi-ink gray paper. Every surface is one step on a single stepped gray ramp (Graphite Ground, then Slate Card, then Raised Slate), and hierarchy comes from that tone and from a feathered wash of blue ink, not from borders and not from glow. One indigo-blue ink marks only what the operator can act on or has selected. Amber appears only where a limit or a caution lives, green means ok, red means danger.

The density is that of a tool used for long sessions in a dark room: a 64px rail, 12px page gutters, 8px between cards, 36px controls, text from 11px up. The page never scrolls; each card scrolls itself. Numbers are tabular so columns of money and counts line up, and addresses and hashes are set in JetBrains Mono so they can be read character by character.

The system rejects the near-black glassy dashboard with neon halos, and the flat grey box wall with a lone blue button. The legacy vyre/lynx look is an anti-reference. The contract sketched a 76px rail with 10.5px labels beneath the icons; the build ships a 64px icon-only rail whose names appear as a tooltip on hover and focus (the 64px value in the tokens is normative).

**Key Characteristics:**
- One stepped gray ramp for surfaces; borders are hairlines, never the main device.
- Blue ink only for actions and selection; the active or selected thing bleeds a feathered wash from its leading edge.
- Every meter shows its limit as an amber end-stop, drawn before the run starts.
- State is never colour alone: a word and an icon or dot always travel with it.
- Soft neutral shadows (offset plus blur), no glow; motion is transform and opacity only.
- Dark theme only; no accent-colour or light-theme switch.

## Colors

A sumi-ink gray scale with one indigo ink and three quiet state colours; no pure black, no brown.

### Primary
- **Ink Blue** (#7ea3ea): the only action colour. Primary buttons, links, the selected checkbox, radio and switch, the active rail icon, the checked menu item, the focused input edge. Hover is Ink Blue Hover (#93b2ee), pressed is Ink Blue Pressed (#6a91da). Text on it is On-Ink Navy (#0d1626). Ink Blue Deep (#4f73c4) is the darker member of the family.
- **Ink Wash** (rgba(126, 163, 234, 0.16)) fading to Ink Wash Faint (rgba(126, 163, 234, 0.03)): the wash-bleed gradient (90deg, wash to faint at 85%) that paints the active rail item, the current group, the selected tab and the checked table row, running from the leading edge. Ink Soft (rgba(126, 163, 234, 0.12)) is the flat tint behind icon tiles and the focus halo of an input.
- **Focus Ring** (#a9c2f2): the 2px outline, 2px offset, on every keyboard-focused control.

### Secondary
- **Caution Amber** (#d9ad5e): limits and cautions only: the meter end-stop, the limit text, the partial connectivity dot, the stopped pill, the banner, the secret timer bar. Its variants are Caution Soft (rgba(217, 173, 94, 0.14)), Caution Wash (rgba(217, 173, 94, 0.07)) and Caution Line (rgba(217, 173, 94, 0.42)).

### Tertiary
- **Positive Green** (#6fbf94): ok, done, connected, strength met. Variants: soft (rgba(111, 191, 148, 0.14)), wash (rgba(111, 191, 148, 0.07)), line (rgba(111, 191, 148, 0.42)).
- **Negative Red** (#e08078): danger, failed, not connected, destructive menu items. Text that must be read on a tint uses Negative Text (#ec9892). Variants: soft (rgba(224, 128, 120, 0.14)), wash (rgba(224, 128, 120, 0.07)), line (rgba(224, 128, 120, 0.42)).

### Neutral
- **Graphite Ground** (#1c1f24): the page. **Slate Card** (#23272d) and **Slate Card Lit** (#272c33): cards and dialogs, drawn as a 180deg gradient from lit to card at 60%. **Raised Slate** (#2a2f36): menus, popovers, toasts, pills, tooltips, skeleton bars. **Sunken Well** (#191c20): inputs, meters, summary boxes, key boxes. **Hover Slate** (#2e343b): hovered choice rows. **Scrim** (rgba(12, 14, 17, 0.62)): behind modals.
- **Hairline** (#343a42), **Hairline Strong** (#444c56), **Card Top Edge** (#3d444d, the lighter 1px top edge of cards, dialogs, menus), **Control Edge** (#717b88, the border of inputs, checkboxes, radios and switches, 3:1 against cards and raised surfaces).
- **Text Primary** (#dfe3e8), **Text Secondary** (#98a1ab), **Text Disabled** (#6a737e).
- **Overlay Hover** (rgba(255, 255, 255, 0.06)): the neutral lift of a hovered button, rail item, menu item or table row. **Overlay Press** (rgba(0, 0, 0, 0.14)): the pressed state.
- **Meter Fill** graded grey, Meter Fill Start (#6a7381) to Meter Fill End (#9aa4b2), so blue stays for actions. **Chart Line** (#b4bcc8) and **Chart Grid** (#343a42); chart areas fade like diluted ink, from 0.42 opacity at the top to 0 at the bottom.

### Named Rules
**The One Ink Rule.** Blue marks what can be acted on or is selected, and nothing else. A hovered row is a neutral lift (Overlay Hover); a checked row bleeds ink.
**The Amber Is A Limit Rule.** Amber appears only for a limit or a caution. It is never decoration and never a second accent.
**The Word Beside The Colour Rule.** Success, failure, caution and connectivity are always a dot or icon plus a word. Colour alone never carries state.
**The Graded Meter Rule.** Meter fill is graded grey; the only coloured part of a meter is the amber end-stop.

## Typography

**Display Font:** Manrope (with system-ui, -apple-system, Segoe UI, sans-serif)
**Body Font:** Manrope (same stack)
**Label/Mono Font:** JetBrains Mono (with ui-monospace, SF Mono, Menlo, Consolas, monospace)

**Character:** Manrope is a friendly geometric sans set at medium weight and above, with tabular figures switched on for the whole UI so numbers align. JetBrains Mono is reserved for addresses, hashes, recovery keys and typed confirmations. Both are self-hosted (Latin and Cyrillic subsets).

### Hierarchy
- **Display** (700, 36px, 1.2, -0.02em): the total balance on the dashboard only.
- **Headline** (700, 22px, 1.2, -0.02em): page titles, auth and start-screen titles, big stat values.
- **Title** (700, 18px, 1.2): dialog titles and settings section heads.
- **Body** (500, 14px, 1.45): default UI text, buttons, inputs, table cells. Body Lead (15px) is used for profile stat values.
- **Label** (600, 12px, 1.45): card titles in Text Secondary, field labels and hints, statusbar, table detail text, tooltips.
- **Caption** (600, 11px): table column heads, pills, menu titles, rail badges. 11px is the minimum functional text size.
- **Mono** (500, 12px; 14px in inputs): addresses, hashes, keys. The brand wordmark alone uses wide tracking (0.14em) at 11-12px bold.

### Named Rules
**The Tabular Rule.** Tabular figures are on for the whole interface; money and counts never use proportional digits.
**The Mono For Machine Strings Rule.** Addresses, hashes, keys and typed gates are mono; names and labels never are.
**The Eleven Pixel Floor Rule.** No functional text is smaller than 11px.

## Layout

A fixed shell: a 64px rail on the left, then a page of three rows (header, body, 36px status bar). The body never scrolls; cards scroll inside themselves (`card__scroll`), so a screen is always exactly one window. Minimum window is 1200x800, the reference canvas is 1440x900.

Spacing is a 4px base (4, 8, 12, 16, 20, 24, 32, 40, 48). Page gutter is 12px, the gap between cards is 8px, card padding is 20px, dialog padding 24px, auth card padding 32px. The dashboard is a 12-column grid with a 96px minimum row. Controls are 36px high (44px for fields and large buttons); the minimum pointer target is 32px, so small buttons, sort buttons and switches never go below it. Icons are 20px (22px in the rail, 16px inline) with a single 1.5 stroke, rounded caps and joins.

The page header has one height on every screen (a 36px control plus 20px above and 16px below), so the title and the primary action never move between list, detail and settings. Column widths in tables are percentages with a 200px cell maximum; long text truncates with an ellipsis and carries its full text as a title.

### Named Rules
**The No Page Scroll Rule.** The page never scrolls; if content does not fit, the card that holds it scrolls.
**The One Header Height Rule.** Every screen's header occupies the same height.

## Elevation & Depth

Depth is tonal first and shadowed second. Surfaces step up through the gray ramp (ground, card, raised), cards carry a vertical lit-to-card gradient and a lighter 1px top edge, and shadows are neutral, offset with a soft blur. Nothing glows; the only coloured halo is the 2px Ink Soft ring around a focused input.

### Shadow Vocabulary
- **Card** (`box-shadow: 0 8px 24px -12px rgba(0, 0, 0, 0.5)`): cards at rest.
- **Menu** (`box-shadow: 0 12px 32px -8px rgba(0, 0, 0, 0.55), 0 2px 6px rgba(0, 0, 0, 0.3)`): menus, popovers, tooltips, toasts, the selection bar.
- **Modal** (`box-shadow: 0 24px 64px -16px rgba(0, 0, 0, 0.65), 0 4px 12px rgba(0, 0, 0, 0.3)`): dialogs, drawers, the auth card.

### Named Rules
**The Tone Before Border Rule.** Separate things by stepping the surface tone first; a hairline is the fallback, not the first move.
**The No Glow Rule.** Shadows are black, offset and soft. A coloured or centred glow is never used.

## Shapes

Soft but not round. Cards, dialogs and the selection bar use a 16px radius; controls, menus, toasts, inputs and the banner use 10px; checkboxes, menu items, skeleton bars and small logos use 6px; pills, meters and switches are fully round (999px). Borders are 1px hairlines; a card has a lighter top edge. The only side-specific line is the 1px right edge of the rail and the 1px left edge of the drawer. Radios and the connectivity dot are circles.

## Components

### Buttons
Character: quiet rectangles that become the one blue thing on the screen when they matter.
- **Shape:** 10px radius, 36px high (44px large, 32px small), 16px horizontal padding, 1px border, 8px gap to a 16px icon.
- **Primary:** Ink Blue fill, On-Ink Navy label, bold. One per view where possible.
- **Secondary:** Slate Card fill, Hairline border, Text Primary label.
- **Ghost:** transparent, Text Secondary label; used for icon buttons and toolbar actions.
- **Danger:** Negative Soft fill, Negative Red border, Negative Text label.
- **Hover / Focus / Press:** hover adds the Overlay Hover layer by opacity (120ms); press adds Overlay Press; focus is the 2px Focus Ring with 2px offset. Disabled is Raised Slate with Text Disabled and no pointer events. Loading shows a 16px spinner and sets aria-busy.

### Fields, switch, checkbox, radio
- **Style:** inputs are 44px, Sunken Well fill, 1px Control Edge border, 10px radius; mono inputs for addresses and typed gates; label above in Label size, hint and error below. The error is a red word with an alert icon and the border turns Negative Red.
- **Focus:** the border turns Ink Blue with a 2px Ink Soft halo.
- **Checkbox and radio:** a 20px box (16px radio mark) with a Control Edge border; checked is Ink Blue with an On-Ink check that eases in by opacity and scale. The target around them is at least 32px.
- **Switch:** 36x20 track with Control Edge; on fills the track with Ink Blue by opacity and moves the thumb 16px; the state is always a word beside it.

### Pills and status
- **Pill:** 22px high, round, Raised Slate with Text Secondary at 11px. Kinds: run (Text Primary), done (Positive Soft and green), failed (Negative Soft and Negative Text), stopped (Caution Soft and amber). Each carries a word and, where meaningful, a 16px icon.
- **Status:** an 8px dot plus a word (ok green, fail red, unchecked grey). Connectivity indicator: bottom right of the status bar, dot plus "Connected", "Partial" (amber) or "Not connected" (red); it opens a popover with the data sources.

### Meters
A 8px round Sunken Well track with a graded grey fill and a 2px amber end-stop at the right edge that overhangs the track by 3px at top and bottom. The stop is drawn before anything runs, so the limit is visible from the start. When the limit is reached the fill meets the stop and the text beside it says so in words. The meter carries role=progressbar with a value and a label. The drain bar (a caution timer shown while a secret is visible) is an amber bar that scales down on transform only and stays full under reduced motion.

### Cards / Containers
- **Corner Style:** 16px.
- **Background:** Slate Card with a lit gradient from Slate Card Lit; Hairline border with a Card Top Edge.
- **Shadow Strategy:** the Card shadow.
- **Internal Padding:** 20px; 12px between title and content. Cards are never nested.

### Tables
- Dense list tables (`tbl--rows`) have a sticky 11px Text Secondary head, 1px hairline row separators and rows about 49px high (36px control plus 12px). `tbl--fixed` sets percentage column widths; `--cell-max` (200px) caps free cells.
- **Sortable headers:** built by `u.sorter`; each header is a `.sortbtn` button inside a th with `aria-sort`. The chevron holds its space, shows on hover and focus, and stays on for the active column; ascending turns it over. In right-aligned numeric columns the chevron sits on the left of the label. The URL carries the column (`by`) and direction (`sort`); the button has `data-keep` so focus survives the re-render.
- **Row states:** hover lifts the cells with Overlay Hover (set on the td). A row whose checkbox is checked (`tr:has(.col-check input:checked)`) gets the wash-bleed on the row itself, not on the cells, so the wash runs once across the whole row.

### Selection bar
A raised, 16px-radius bar that rises (translateY 8px to 0, opacity) over the bottom of a table card when rows are checked: the count in bold, the actions, a spacer.

### Dialogs and confirmations
- 440px wide (560px wide variant, 640px large), 24px padding, Card gradient, Modal shadow, a 44px icon tile at the top (Ink Soft tile for informative, Negative Soft for danger), an 18px bold title, secondary body text, optional content, and a right-aligned footer with secondary then primary (or danger).
- **Summary box (`u.sumbox`):** a Sunken Well list of label and value rows, addresses in mono and fully shown, with an amber note with an alert icon for what cannot be undone. Dangerous or irreversible actions restate their scope (counts, source, fee) here.
- **Typed gate:** the confirm button is disabled until the operator types the exact word or number (`data-typed` on the input, `data-gates` naming the button) or ticks a gating checkbox. A dangerous action uses the danger icon tile and the danger button; a heavy action (many items at once, such as mass sell, a batch or deleting profiles) is gated by typing the count or word.
- **Secret dialogs:** show the secret in a key box with the amber `u.drain` timer bar and say whose secret it is.
- **Behavior:** a scrim fades in over 180ms, the dialog eases in with opacity, translateY 8px and scale 0.98 (240ms, ease-out). Tab and Shift+Tab are trapped inside the modal, Escape closes, focus moves to the first control on open and returns to the opener on close.

### Brand marks
The mark is the **Hex symbol** (a hexagonal S of two folded ribbons) with the **Metal wordmark** (wide letters with flat ends; Thin from 150 px, Bold below). Both live in the Ink Wash palette through `--brand-steel-*` (text, secondary text and the blue ink as the deep shade) and are drawn as inline SVG with a transparent background. They show in the side rail (symbol, 32px), on the sign-in and vault card head (lockup, symbol 28px with the bold wordmark), in Settings > About (lockup, symbol 48px with the thin wordmark) and as the favicon. Rules: the symbol is never smaller than 16px; keep a quarter of the symbol height clear around it; on a light ground use the mono ink version; never add a frame, a glow or a shadow, and never recolour outside the tokens. Details: `docs/BRAND.md`.

### Row context menu and exchange submenus
A row menu opens on a right click (at the pointer), on the row's "..." button, on the selection bar's "Actions" button, or from the keyboard (Menu key, Shift+F10); it is the same markup everywhere: a muted header that says what it acts on ("5 wallets"), then the actions, with the destructive one last and red. An item that leads to a list ("Deposit to exchange", "Withdraw from exchange") carries a chevron and opens a second menu beside it on hover or ArrowRight; ArrowLeft and Escape close it first. A right click on an unselected row selects that row alone; on a selected row it keeps the whole selection. In the submenu a choice that cannot be used stays listed in Text Disabled with the reason beside it ("Not connected", "No deposit address"); a choice that works for only some of the selected wallets stays active and says how many are skipped. The menu never leaves the window.

### Export with secrets
A file export of wallets or profiles is always encrypted with the master password (the dialog says so and asks for it, the primary button stays disabled until it is typed). When the file can carry private keys the dialog is gated further: the key column is off by default; ticking it reveals an amber warning and a typed word, and the primary button stays disabled until the word is typed as well. The preview shows the file's columns and sample rows with a placeholder where a key would be: the interface never displays a key. A dialog taller than the window scrolls inside itself and keeps its buttons pinned at the bottom.

### Smart amount field
One mono field takes an exact amount, a percent of the balance, a range with a random amount per wallet, or the word for all. A regular expression checks it on every keystroke and a status line under it says, in words, how the text is understood, the total, and which wallets are skipped (a check and plain secondary text for what is fine, an alert icon with Caution Amber for a skip, Negative Text for an error that blocks the button); the primary button stays disabled while the text is invalid. State is never colour alone: every line carries an icon.

### Menus, popovers, tooltips
Raised Slate, 10px radius, Menu shadow, 1px hairline with a Card Top Edge. Menus (`role=menu`, 232px, 36px items with 6px radius) support ArrowUp/ArrowDown, Home and End; a checked item turns Ink Blue and shows a check; a danger item is red; separators are 1px hairlines. Tab lists (`role=tablist`) use ArrowLeft/ArrowRight, Home and End, and the selected tab takes the wash-bleed. Popovers are 360px, tooltips 260px maximum. All ease in on opacity and transform over 180ms.

### Toasts
380px, Raised Slate, bottom right above the status bar. A coloured first icon (green success, red error, amber warning, blue info) plus a bold title and secondary text, and a close button; slides in 8px from the right.

### Drawers
A 380px (520px large) panel from the right edge, Slate Card, 1px hairline on the left edge, Modal shadow; opens by opacity and a 24px translate.

### Navigation (rail)
64px wide, Slate Card, 1px hairline on the right. 22px line icons in 48px items, 10px radius, 4px gap; Text Secondary at rest, Overlay Hover on hover, and the current page takes the wash-bleed with an Ink Blue icon. Names show as a tooltip to the right after a 280ms delay on hover or focus. Counters are small round pills (16px) at the top right of an item, Ink Blue on On-Ink, hidden when the count is zero and on the empty, loading and error states of the item's own screen.

### Banners
10px radius, 1px line and a faint wash in the matching state colour (caution by default; ok and bad variants), a state-coloured icon, text in Text Primary.

### Skeleton, empty, error, offline
- **Skeleton:** Raised Slate bars (14px lines, 6px radius) pulsing opacity to 0.45; the page body is marked aria-busy and a screen-reader status says "loading".
- **Empty:** centred or left-aligned secondary text under a bold title with the next action.
- **Error and offline:** a banner explains what happened and what to do; offline shows the last saved data with timestamps and the connectivity indicator in red.

### Behavior notes
- **Focus model:** a modal takes focus; closing returns it to its opener; any control that causes a re-render is found again by `keyOf` (an id with `data-keep`, then `data-param`, `data-overlay`, `data-go`) so keyboard focus stays on it.
- **Motion:** only transform and opacity, 120ms for small hovers, 180ms for opening, 240ms for larger slides, `cubic-bezier(0.16, 1, 0.3, 1)`. A change of screen, tab, wizard step or exchange enters like a modal: the page header and body fade in while shifting up 8px (240ms); filters, sorting, selection and overlays do not replay it. `prefers-reduced-motion` shrinks transitions to near zero; the `freeze` off-switch removes all transitions and animations for stable captures.

## Do's and Don'ts

### Do:
- **Do** build hierarchy from the gray ramp and a feathered ink wash, then add a hairline only if tone is not enough.
- **Do** use Ink Blue for actions and selection only; give the selected or active thing the wash-bleed from its leading edge.
- **Do** draw every meter's limit as an amber end-stop before the run starts, with the numbers in words beside it.
- **Do** pair every state colour with a word and an icon or dot.
- **Do** keep controls at 36px (44px for fields and large buttons) and every pointer target at 32px or more.
- **Do** keep text at 11px or larger, tabular figures on, and set addresses and hashes in JetBrains Mono.
- **Do** keep one header height across screens, 8px between cards and 12px page gutters; let cards scroll, never the page.
- **Do** ease overlays in with transform and opacity only (160-240ms, ease-out) and honour `prefers-reduced-motion`.
- **Do** make irreversible actions a typed gate that restates the scope in a summary box.
- **Do** encrypt every wallet or profile export with the master password, gate a key column behind a typed word and a warning, and never show a key in the preview.
- **Do** use the brand marks only as the files and the inline builder in `brand.js` provide them (steel on dark, mono ink on light); keep the clear space and the minimum sizes.
- **Do** put the same actions in the row menu, the "..." button and the selection bar, and keep the selection in the URL so a menu or a dialog knows what is selected.
- **Do** keep icons to one 1.5 stroke, line style.

### Don't:
- **Don't** use a coloured border-left or border-right wider than 1px as an accent.
- **Don't** use glow shadows or any coloured halo around a surface.
- **Don't** use gradient text.
- **Don't** use emoji; icons are the inline line set.
- **Don't** nest a card inside a card.
- **Don't** add an accent-colour switch or a light theme.
- **Don't** use blue for something that cannot be acted on, or amber for something that is not a limit or a caution.
- **Don't** fill a meter with blue or amber; fill is graded grey.
- **Don't** show a hovered row in blue; hover is a neutral lift.
- **Don't** let the page scroll or put a surface at pure black.

### Known gaps (deliberately not taken)
Recorded as gaps in the build, not as rules; each may be taken only on the owner's word.
- Dashboard composition: some cards end in half-cut rows.
- Table rows are 49px high (accepted density, a table decision).
- The run wizard "Limits" step has no amber end-stop preview.
- Radio groups in two dialogs are unlabelled.
- Tables have no captions.
- Row selection inside dialogs is static: the dialog does not know a live selection.
- Headers of non-sortable columns carry no icon.
- The secret timer bar is amber, kept as a caution state.
- Not canonized, drift in the build: the rail counter pill, the info icon tiles in dialogs and the start steps, and the info toast icon use Ink Blue for things that cannot be acted on; do not extend them to new surfaces.
