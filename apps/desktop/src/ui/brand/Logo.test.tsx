import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LOGO_FILES, LOGO_NAMES, Logo, Monogram } from "./Logo";

const PROTOTYPE_LOGOS = join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "..",
  "..",
  "prototype",
  "assets",
  "logos",
);

describe("Logo", () => {
  it("knows the six networks, eight exchanges and USDC of the reference", () => {
    expect(LOGO_NAMES).toEqual([
      "ethereum",
      "bitcoin",
      "solana",
      "cosmos",
      "ton",
      "sui",
      "binance",
      "bybit",
      "kucoin",
      "gate",
      "okx",
      "mexc",
      "bingx",
      "htx",
      "usdc",
    ]);
  });

  it.each(Object.entries(LOGO_FILES))(
    "ships %s as an unchanged copy of the reference file",
    (_, file) => {
      const ours = readFileSync(join(import.meta.dirname, "logos", `${file}.svg`), "utf8");
      expect(ours).toBe(readFileSync(join(PROTOTYPE_LOGOS, `${file}.svg`), "utf8"));
    },
  );

  it("draws a logo file as a decorative picture when the name stands next to it", () => {
    const { container } = render(<Logo name="ethereum" />);
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("alt", "");
    // Vite serves the file by its name or inlines a small one as a data URI (the window's CSP allows data:).
    expect(decodeURIComponent(img?.getAttribute("src") ?? "")).toMatch(
      /networks-ethereum\.svg|ethereum__a/,
    );
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("is an image named by its label", () => {
    render(<Logo name="binance" label="Binance" />);
    expect(screen.getByRole("img", { name: "Binance" })).toBeInTheDocument();
  });

  it.each([
    ["mexc", "MX"],
    ["bingx", "BX"],
    ["htx", "HT"],
  ] as const)("draws %s as the monogram %s until its mark is cleared (Q04)", (name, letters) => {
    const { container } = render(<Logo name={name} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toBe(letters);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    render(<Logo name={name} label={name.toUpperCase()} />);
    expect(screen.getByRole("img", { name: name.toUpperCase() })).toHaveTextContent(letters);
  });

  it("has a large size with a class of its own", () => {
    const { container } = render(
      <>
        <Logo name="okx" />
        <Logo name="okx" size="lg" />
      </>,
    );
    const [md, lg] = [...container.querySelectorAll("img")];
    expect(lg?.classList.length).toBe((md?.classList.length ?? 0) + 1);
  });

  it("draws an asset without a logo as its first two letters on the monogram tile (E04)", () => {
    const { container } = render(
      <>
        <Monogram text="PYTH" />
        <Logo name="mexc" />
      </>,
    );
    const [asset, exchange] = [...container.querySelectorAll("span")];
    expect(asset).toHaveTextContent(/^PY$/);
    expect(asset).toHaveAttribute("aria-hidden", "true");
    expect(asset?.className).toBe(exchange?.className);
  });
});
