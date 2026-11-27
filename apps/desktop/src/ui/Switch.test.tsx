import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Switch } from "./Switch";

describe("Switch", () => {
  it("is a switch named by its label, off by default", () => {
    render(<Switch label="Enabled" />);
    const toggle = screen.getByRole("switch", { name: "Enabled" });
    expect(toggle).toHaveAttribute("aria-checked", "false");
    expect(toggle).toHaveAttribute("type", "button");
  });

  it("turns on and off when clicked, and reports the new state", () => {
    const onChange = vi.fn();
    render(<Switch label="Enabled" onChange={onChange} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    expect(onChange).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("switch"));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("starts on with defaultChecked and follows checked when controlled", () => {
    const { rerender } = render(<Switch label="Enabled" defaultChecked />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    rerender(<Switch label="Enabled" checked={false} onChange={() => undefined} />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  });

  it("does nothing when disabled", () => {
    const onChange = vi.fn();
    render(<Switch label="Enabled" disabled onChange={onChange} />);
    fireEvent.click(screen.getByRole("switch"));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("switch")).toBeDisabled();
  });

  it("may be named apart from the word it shows (prototype `.switch` with aria-label, PL04)", () => {
    render(<Switch label="Enabled" name="Disable bridge" checked onChange={() => undefined} />);
    expect(screen.getByRole("switch", { name: "Disable bridge" })).toHaveTextContent("Enabled");
  });
});
