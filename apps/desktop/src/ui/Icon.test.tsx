import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ICON_NAMES, Icon } from "./Icon";

describe("Icon", () => {
  it("has an icon for each of the nine sections and the settings", () => {
    expect(ICON_NAMES).toEqual([
      "dashboard",
      "profiles",
      "wallets",
      "exchanges",
      "projects",
      "runs",
      "plugins",
      "log",
      "settings",
    ]);
  });

  it.each(ICON_NAMES)("draws %s as a decorative 24-grid svg", (name) => {
    const { container } = render(<Icon name={name} />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg?.querySelectorAll("path, circle, rect").length).toBeGreaterThan(0);
  });

  it("passes a class name to the svg", () => {
    const { container } = render(<Icon name="runs" className="x" />);
    expect(container.querySelector("svg")).toHaveClass("x");
  });
});
