---
version: 1
slug: "prototype-index-html"
primary_target: "prototype/index.html"
related_targets: []
---

# Surface brief: OBSYD reference prototype (prototype/index.html)

Mode: Operate. Visitor: a single operator (later any local user) working long desk sessions, 1–2 screens, often in a dark room. Job: read state in seconds, start a bounded run, read the log, manage profiles/wallets/exchanges/projects/plugins. Constraints: window 1440×900 reference, min 1200×800, no page scroll (cards scroll), dark only, EN+RU, motion transform/opacity only. Scope: all screens in the screen list (design folder of the vault). Unresolved: auto-lock default, per-run spend ceiling, backup format (demo values only).

## Direction contract

THESIS: A calm operator console built from soft graded grays: hierarchy comes from tone and a feathered ink wash, not from borders and glow, and one blue ink marks only what can be acted on. It refuses the near-black glassy dashboard with neon halos and the flat grey box wall with a lone blue button.

OWN-WORLD: Sumi-ink gray wash with an indigo-blue ink. Ground #1c1f24, card #23272d (tone gradient from #272c33), raised #2a2f36, hairline #343a42 with a lighter 1px top edge on cards; text #dfe3e8, muted #98a1ab; accent blue ink #7ea3ea with dark label #0d1626; amber #d9ad5e only for limits and cautions, green #6fbf94 ok, red #e08078 danger; no pure black, no brown. Manrope with tabular figures for UI and numbers, JetBrains Mono for addresses and hashes. Cards 16px radius, soft neutral shadow; controls 10px radius. Left rail 76px: 22px line icons (one 1.5 stroke), 10.5px labels beneath, counters as small blue pills.

STORY: The operator opens OBSYD, sees total value, its change, top wallets, quotes and current work in seconds, trusts that limits are drawn before anything runs, and starts or resumes work without hunting.

FIRST VIEWPORT: Dashboard at 1440×900. Rail 76px at left; header with title, updated time and the blue "Refresh balances" button; a wide card (two columns) with total balance at left and the value-change chart at right (network and period selectors); quotes as a tall right column; top wallets and current work (runs with meters, or the To Do panel when none run) below; connectivity indicator bottom right; no page scroll; the futures block exists only when positions exist.

FORM: Ink wash on indigo, candidate 7 of my own grounded list (sumi gray scale with aizome indigo), seed: 64163162f237d336.

SIGNATURE MOVE: Wash bleed. The active or selected thing (rail item, table row, focused card) gets a feathered blue-ink wash that bleeds from its leading edge, and chart areas fade like diluted ink. Every meter shows its limit as an amber end-stop drawn before the run starts.

MOTION: Menus, popovers and modals ease in with transform and opacity only, 160–220 ms, ease-out; prefers-reduced-motion removes movement.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
