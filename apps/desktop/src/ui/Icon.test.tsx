import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ICON_NAMES, Icon } from "./Icon";

describe("Icon", () => {
  it("has the nine section icons, the icons of the form controls, the status components, the menus, the password rules and the file row", () => {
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
      "download",
      "trash",
      "more",
      "refresh",
      "eye",
      "eye-off",
      "chevron-down",
      "chevron-right",
      "arrow-left",
      "alert",
      "check",
      "minus",
      "stop",
      "clock",
      "info",
      "x",
      "edit",
      "file",
      "folder",
      "copy",
      "circle",
      "lock",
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
