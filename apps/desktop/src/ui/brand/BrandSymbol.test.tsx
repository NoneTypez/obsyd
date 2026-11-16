import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandSymbol } from "./BrandSymbol";

describe("BrandSymbol", () => {
  it("is an image named by the label it is given", () => {
    render(<BrandSymbol label="OBSYD" />);
    expect(screen.getByRole("img", { name: "OBSYD" })).toBeInTheDocument();
  });

  it("paints with tokens, not with colour literals", () => {
    const { container } = render(<BrandSymbol label="OBSYD" />);
    const html = container.innerHTML;
    expect(html).not.toMatch(/#[0-9a-f]{3,8}/i);
    expect(html).toContain("var(--brand-steel-deep)");
  });

  it("keeps ids of the gradients unique when it is drawn twice", () => {
    const { container } = render(
      <>
        <BrandSymbol label="a" />
        <BrandSymbol label="b" />
      </>,
    );
    const ids = [...container.querySelectorAll("linearGradient")].map((node) => node.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(8);
  });
});
