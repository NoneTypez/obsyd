import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ICON_NAMES, Icon } from "./Icon";

describe("Icon", () => {
  it("has the full set of the prototype in its order, and `minus` for the mixed checkbox", () => {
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
      "eye",
      "eye-off",
      "copy",
      "check",
      "alert",
      "info",
      "x",
      "chevron-down",
      "chevron-right",
      "arrow-left",
      "lock",
      "key",
      "file",
      "download",
      "more",
      "trash",
      "edit",
      "folder",
      "shield",
      "refresh",
      "plus",
      "wifi",
      "pause",
      "stop",
      "layout",
      "grip",
      "resize",
      "arrow-right",
      "sliders",
      "mail",
      "phone",
      "at",
      "message",
      "send",
      "code",
      "link",
      "search",
      "globe",
      "users",
      "circle",
      "clock",
      "minus",
    ]);
  });

  it.each(ICON_NAMES)("draws %s as a decorative 24-grid svg", (name) => {
    const { container } = render(<Icon name={name} />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg?.querySelectorAll("path, circle, rect").length).toBeGreaterThan(0);
  });

  it("draws a small icon with an extra class", () => {
    const { container } = render(
      <>
        <Icon name="check" />
        <Icon name="check" size="sm" />
      </>,
    );
    const [normal, small] = [...container.querySelectorAll("svg")];
    expect(small?.classList.length).toBe((normal?.classList.length ?? 0) + 1);
  });

  it("passes a class name to the svg", () => {
    const { container } = render(<Icon name="runs" className="x" />);
    expect(container.querySelector("svg")).toHaveClass("x");
  });
});
