import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandSymbol } from "./BrandSymbol";
import { Wordmark } from "./Wordmark";

describe("Wordmark (bold, for the access screens)", () => {
  it("draws the five letters twice: the metal and its edge, hidden from assistive technology", () => {
    const { container } = render(<Wordmark />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).toHaveAttribute("viewBox", "-4 -4 330 62");
    expect(container.querySelectorAll("path")).toHaveLength(10);
  });

  it("paints with tokens only and keeps its gradient id unique", () => {
    const { container } = render(
      <>
        <Wordmark />
        <Wordmark />
      </>,
    );
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,8}|white/i);
    expect(container.innerHTML).toContain("var(--brand-steel-light)");
    const ids = [...container.querySelectorAll("linearGradient")].map((node) => node.id);
    expect(new Set(ids).size).toBe(2);
  });
});

describe("BrandSymbol inside a lockup", () => {
  it("is hidden when the lockup around it carries the name", () => {
    const { container } = render(<BrandSymbol />);
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("svg")).not.toHaveAttribute("role");
  });
});
