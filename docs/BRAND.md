# OBSYD brand marks

Status: **round 1, variants to choose from.** The concept sheet the author referred to was not available, so three symbols and two wordmarks were drawn from the written description. The author picks one of each; round 2 refines the pair and integrates it (side rail, sign-in card, favicon, About screen, `DESIGN.md`).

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

## Wild style (second direction)
Graffiti wild style: interlocking ribbons with arrow tips and spikes, a slant and a deeper-blue echo behind the letters. Built by `prototype/brand-wild.js` (it finds the crossings from the geometry and weaves them over and under; arrowheads are polygons at the ribbon ends).
- **Symbols:** **WA Swoosh** (one ribbon that rolls over itself and shoots out as an arrow), **WB Shard** (a ring of three angular ribbons, each ending in a spike over the next).
- **Wordmarks:** **WA Tag** (flowing letters, spurs with arrows on B, Y and D), **WB Shard** (angular, heavier, mitred).
First sketches: the letters read as OBSYD but the drawing still needs refining once the author says which direction to push.

## Files (`prototype/assets/brand/`)
`obsyd-symbol-{a,b,c}.svg`, `obsyd-wordmark-{1,2}.svg`, `obsyd-wild-symbol-{a,b}.svg`, `obsyd-wild-wordmark-{a,b}.svg` (steel colour), and for each a `-mono.svg` (paints with `currentColor`, for inline use), `-mono-on-dark.svg` and `-mono-on-light.svg` (ready to use as an image).

## React components (stage P3b)
The repository has no application code yet, so the components are specified here and written when the app has a `src/`:
- `ObsydLogo`: props `size` (number, px), `className`, `variant` (`"default" | "mono"`).
- `ObsydWordmark`: props `width` (number, px), `className`, `variant` (`"default" | "mono"`).
- `ObsydBrand`: props `layout` (`"horizontal" | "vertical"`), `symbolSize`, `wordmarkWidth`, `className`, `variant`; renders the symbol and the wordmark with separately controlled sizes.
They wrap the same SVG markup (inline, so `currentColor` and the brand tokens apply) and keep `aria-hidden` unless a label is given.
