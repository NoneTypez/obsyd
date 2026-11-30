/**
 * What «About» names (ST-09): the fonts and the logo set the window ships, with their licenses — the files are in
 * `ui/fonts` and `ui/brand/logos` (its `LICENSE`) — and the exchanges drawn as letter monograms until Q04. Names
 * of works and licenses are data, not words of the catalog; what each is for is (`st.about.what.*`).
 */
export const LICENSES = [
  { id: "manrope", name: "Manrope", license: "SIL OFL 1.1" },
  { id: "jbmono", name: "JetBrains Mono", license: "SIL OFL 1.1" },
  { id: "web3icons", name: "@web3icons/core", license: "MIT" },
] as const;

/** The exchanges without a logo of their own, drawn as monograms (`ui/brand/Logo`). */
export const MONOGRAMS = ["MEXC", "BingX", "HTX"] as const;
