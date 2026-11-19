# OBSYD brand marks

The brand is the **Hex symbol** with the **Metal wordmark** (thin and bold cuts), drawn from the author's reference screenshots and in the app since 2026-11-16. Earlier explored directions (calm interlaced ribbons, graffiti wild style) were removed on 2026-11-16 once the author chose this pair; they remain in the git history (pull request #27).

## Source of truth
- Geometry lives in one place: `prototype/brand.js`. It builds inline SVG for the prototype and for the preview screen (`?screen=brand`).
- `node tools/p2/brand.mjs` writes the standalone files to `prototype/assets/brand/`; `node tools/p2/brand.test.mjs` checks that they match the builder, are vector only (no raster, no base64, no text, no font), keep a transparent background and use the app palette.
- Brand colours are tokens in `prototype/tokens.css` (`--brand-steel-light` = text, `--brand-steel-mid` = secondary text, `--brand-steel-deep` = the blue ink as the deep shade, `--brand-ink-on-dark`, `--brand-ink-on-light`), so the marks live in the Ink Wash palette. The standalone files get the resolved values.

## Symbol: Hex
A hexagonal S made of two C-shaped ribbons that face each other: an upper ribbon that wraps the top and ends in a tab at the lower left, a lower ribbon that wraps the bottom and ends in a tab inside the hole. Flat isometric faces with a steel gradient, a darker wall and an under-layer for depth. The glassy app-icon tile of the reference screenshot is not part of the mark (no frame).

## Wordmark: Metal
Wide letters with flat terminals and soft rounded corners: a stadium O, a B of two stacked bowls (open on the left in the bold cut, with a stem in the thin cut), a flat S, a Y (the thin cut ends in a long blade below the baseline) and a D drawn as a reversed C. A light edge line gives the metallic bevel. **Metal Thin** from 150 px wide, **Metal Bold** below that (never below 80 px).

## Files (`prototype/assets/brand/`)
`obsyd-symbol.svg`, `obsyd-wordmark-thin.svg`, `obsyd-wordmark-bold.svg` (steel), and for each a `-mono.svg` (paints with `currentColor`, for inline use), `-mono-on-dark.svg` and `-mono-on-light.svg` (ready to use as an image).

## Where the marks are used in the app
- **Side rail:** the Hex symbol, 32 px (`--brand-rail-size`), `role="img"` with the name OBSYD; not a button.
- **Sign-in and vault screens:** the card head shows the lockup, Hex 28 px with Metal Bold 112 px; the step label stays on the right.
- **Settings > About:** the lockup, Hex 48 px with Metal Thin 190 px, above the version row.
- **Favicon:** `assets/brand/obsyd-symbol.svg`.

## Rules
- **Colour:** on a dark ground use the steel version; on a light ground use the mono ink version (`-mono-on-light`); on a photo or a single-colour surface use `-mono` with `currentColor`.
- **Size:** the symbol is never smaller than 16 px; Metal Thin from 150 px wide, Metal Bold below that and never below 80 px wide.
- **Clear space:** a quarter of the symbol height on every side.
- **Never:** recolour outside the tokens, stretch or rotate, add a frame, a container, a glow or a shadow, put the symbol on a busy background, or set the wordmark in a font.
- **Lockup:** the symbol on the left, the wordmark on its right, vertically centred; a vertical lockup puts the symbol over the wordmark with a gap of half the symbol height.

## React components (`apps/desktop/src/ui/brand`, task C07)
The geometry is a port of `prototype/brand.js` (`brand-geometry.ts`, `wordmark-geometry.ts`); `brand-reference.test.tsx` renders every variant and compares the SVG with the prototype builder, so the two cannot drift. The edge line of the steel wordmark uses the `--brand-ink-on-dark` token where the prototype writes white.
- `BrandSymbol`: props `label` (the name; without it the mark is decorative), `variant` (`"default" | "mono"`), `size` (drawn width in px, for specimens), `className`.
- `Wordmark`: props `weight` (`"thin" | "bold"`, bold by default), `variant`, `width`, `label`, `className`.
- `BrandLockup`: props `label` (required: the lockup is one image, the marks inside are hidden), `layout` (`"horizontal" | "vertical"`), `weight`, `symbolSize`, `wordWidth`, `variant`, `className`.
The mono variant paints with `currentColor`; a ground gives the colour with `--brand-ink-on-dark` or `--brand-ink-on-light`. Gradient ids come from `useId`, so any number of marks share a page. In the interface a class sizes the marks with tokens (`--brand-rail-size`, `--brand-auth-*`, `--brand-about-*`); the pixel sizes are for the brand page of the dev build (`?screen=brand`, route `/dev/brand`).
