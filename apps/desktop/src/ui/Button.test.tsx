import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./Button";

describe("Button", () => {
  it("is a button named by its text, of type button by default", () => {
    render(<Button>Start run</Button>);
    const button = screen.getByRole("button", { name: "Start run" });
    expect(button).toHaveAttribute("type", "button");
  });

  it("calls onClick", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Go</Button>);
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("can be a submit button", () => {
    render(<Button type="submit">Save</Button>);
    expect(screen.getByRole("button")).toHaveAttribute("type", "submit");
  });

  it("is disabled and does not click when disabled", () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Go
      </Button>,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button")).toBeDisabled();
    expect(onClick).not.toHaveBeenCalled();
  });

  it("is busy and disabled while loading, and keeps its text", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Refreshing…
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Refreshing…" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("draws an icon before the text, hidden from assistive technology", () => {
    const { container } = render(<Button icon="runs">Start run</Button>);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button", { name: "Start run" })).toContainElement(svg as SVGElement);
  });

  it("draws a lead (a logo) as its own part before the text, like an icon", () => {
    render(<Button lead={<img alt="" data-testid="logo" />}>Binance</Button>);
    const button = screen.getByRole("button", { name: "Binance" });
    expect(button.firstElementChild).toBe(screen.getByTestId("logo"));
    expect(button.lastElementChild).toHaveTextContent("Binance");
  });

  it("is named by aria-label when it has only an icon", () => {
    render(<Button iconOnly icon="more" aria-label="More actions" />);
    expect(screen.getByRole("button", { name: "More actions" })).toBeInTheDocument();
  });

  it("passes other button attributes through", () => {
    render(<Button title="Hint">Go</Button>);
    expect(screen.getByRole("button")).toHaveAttribute("title", "Hint");
  });

  it("keeps the kind and the size on the button", () => {
    render(
      <Button kind="primary" size="lg" block>
        Go
      </Button>,
    );
    expect(screen.getByRole("button").classList.length).toBeGreaterThan(3);
  });
});
