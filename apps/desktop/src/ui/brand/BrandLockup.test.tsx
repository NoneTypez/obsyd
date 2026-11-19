import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandLockup } from "./BrandLockup";

describe("BrandLockup", () => {
  it("is one image named by its label, the two marks inside are decorative", () => {
    render(<BrandLockup label="OBSYD" layout="horizontal" weight="thin" />);
    const lockup = screen.getByRole("img", { name: "OBSYD" });
    const marks = [...lockup.querySelectorAll("svg")];
    expect(marks).toHaveLength(2);
    for (const mark of marks) expect(mark).toHaveAttribute("aria-hidden", "true");
  });

  it("paints both marks with the current colour in the mono version", () => {
    const { container } = render(
      <BrandLockup label="OBSYD" layout="vertical" weight="bold" variant="mono" />,
    );
    expect(container.querySelectorAll("linearGradient")).toHaveLength(0);
    expect(
      container.querySelectorAll('[fill="currentColor"], [stroke="currentColor"]'),
    ).toHaveLength(3);
  });
});
