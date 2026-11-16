# OBSYD brand marks

Status: **chosen: Hex (symbol) with Metal Thin / Metal Bold (wordmark), in the app since 2026-11-16.** The calm and wild directions are kept as explored alternatives. History of the work: **variants to choose from.** The concept sheet the author referred to was not available at first, so three calm symbols and two wordmarks were drawn from the written description, then a wild-style direction on request, then a direction drawn from the author's two reference screenshots. The author picks one of each; round 2 refines the pair and integrates it (side rail, sign-in card, favicon, About screen, `DESIGN.md`).

## Source of truth
- Geometry lives in one place: `prototype/brand.js`. It builds inline SVG for the prototype and the preview screen (`?screen=brand`).
- `node tools/p2/brand.mjs` writes the standalone files to `prototype/assets/brand/`; `node tools/p2/brand.test.mjs` checks that they match the builder, are vector only (no raster, no base64, no text, no font) and have a transparent background.
- Brand colours are tokens in `prototype/tokens.css` (`--brand-steel-light`, `--brand-steel-mid`, `--brand-steel-deep`, `--brand-ink-on-dark`, `--brand-ink-on-light`). The application colour system is not changed.

## Symbol (two interlaced ribbons)
Each variant is two ribbons with a real over-and-under weave; the gap at a crossing is a hole cut with an SVG mask, so the background stays transparent and no frame, square or container exists. Steel gradient (light steel to steel blue to accent blue) with a soft highlight along each ribbon.
- **A Twist:** a ring whose two strands swap tracks twice (2 crossings).
- **B Braid:** a ring whose two strands swap tracks four times (4 crossings), a woven knot.
- **C Linked:** two rounded-square links interlocked side by side (2 crossings).

## Wordmark
Five letters, each its own path on one grid (cap height 36, stroke 3.2, optical spacing); no font is used.
- **1 Round terminals:** monoline, round caps and joins.
- **2 Cut corners:** monoline, flat caps, mitred joins, chamfered bowls (more industrial).

## Reference direction (drawn from the author's two screenshots, 2026-11-16)
Built by `prototype/brand-ref.js` from the screenshots the author put on the desktop.
- **Symbol R "Hex":** a hexagonal S made of two C-shaped ribbons that face each other (an upper ribbon that wraps the top and ends in a tab at the lower left, a lower ribbon that wraps the bottom and ends in a tab inside the hole), flat isometric faces with a steel gradient, a darker wall and an under-layer for depth. The glassy app-icon tile in the screenshot is not part of the mark (no frame).
- **Wordmark R1 "Metal Bold" and R2 "Metal Thin":** wide letters with flat terminals and soft rounded corners: a stadium O, a B of two stacked bowls (open on the left in the bold one, with a stem in the thin one), a flat S, a Y (the thin one ends in a long blade below the baseline), and a D drawn as a reversed C. A light edge line gives the metallic bevel.
- The geometry was read off the screenshots with a coordinate grid; it is a faithful first pass, not a trace, so small differences (exact curvature, shading) remain.

## Wild style (second direction)
Graffiti wild style: interlocking ribbons with arrow tips and spikes, a slant and a deeper-blue echo behind the letters. Built by `prototype/brand-wild.js` (it finds the crossings from the geometry and weaves them over and under; arrowheads are polygons at the ribbon ends).
- **Symbols:** **WA Swoosh** (one ribbon that rolls over itself and shoots out as an arrow), **WB Shard** (a ring of three angular ribbons, each ending in a spike over the next).
- **Wordmarks:** **WA Tag** (flowing letters, spurs with arrows on B, Y and D), **WB Shard** (angular, heavier, mitred).
First sketches: the letters read as OBSYD but the drawing still needs refining once the author says which direction to push.

## Files (`prototype/assets/brand/`)
`obsyd-symbol-{a,b,c}.svg`, `obsyd-wordmark-{1,2}.svg`, `obsyd-wild-symbol-{a,b}.svg`, `obsyd-wild-wordmark-{a,b}.svg`, `obsyd-ref-symbol-h.svg`, `obsyd-ref-wordmark-{bold,thin}.svg` (steel colour), and for each a `-mono.svg` (paints with `currentColor`, for inline use), `-mono-on-dark.svg` and `-mono-on-light.svg` (ready to use as an image).

## React components (stage P3b)
The repository has no application code yet, so the components are specified here and written when the app has a `src/`:
- `ObsydLogo`: props `size` (number, px), `className`, `variant` (`"default" | "mono"`).
- `ObsydWordmark`: props `width` (number, px), `className`, `variant` (`"default" | "mono"`).
- `ObsydBrand`: props `layout` (`"horizontal" | "vertical"`), `symbolSize`, `wordmarkWidth`, `className`, `variant`; renders the symbol and the wordmark with separately controlled sizes.
They wrap the same SVG markup (inline, so `currentColor` and the brand tokens apply) and keep `aria-hidden` unless a label is given.

## Where the marks are used in the app
- **Side rail:** the Hex symbol, 32 px (`--brand-rail-size`), `role="img"` with the name OBSYD; not a button.
- **Sign-in and vault screens:** the card head shows the lockup, Hex 28 px with Metal Bold 112 px; the step label stays on the right.
- **Settings > About:** the lockup, Hex 48 px with Metal Thin 190 px, above the version row.
- **Favicon:** `assets/brand/obsyd-ref-symbol-h.svg`.

## Rules
- **Colour:** the brand tokens reference the app palette (`--brand-steel-light` = text, `--brand-steel-mid` = secondary text, `--brand-steel-deep` = the blue ink as the deep shade). On a dark ground use the steel version; on a light ground use the mono ink version (`-mono-on-light`); on a photo or a single-colour surface use `-mono` with `currentColor`.
- **Size:** the symbol is never smaller than 16 px; Metal Thin is used from 150 px wide, Metal Bold below that and never below 80 px wide.
- **Clear space:** a quarter of the symbol height on every side.
- **Never:** recolour outside the tokens, stretch or rotate, add a frame, a container, a glow or a shadow, put the symbol on a busy background, or set the wordmark in a font.
- **Lockup:** the symbol on the left, the wordmark on its right, vertically centred; a vertical lockup puts the symbol over the wordmark with a gap of half the symbol height.
