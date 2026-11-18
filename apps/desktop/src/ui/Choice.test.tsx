import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Checkbox } from "./Checkbox";
import { Radio, RadioGroup } from "./Radio";

describe("Checkbox", () => {
  it("is a checkbox named by its label", () => {
    render(<Checkbox id="c" label="Include wallets in the pool" defaultChecked />);
    expect(screen.getByRole("checkbox", { name: "Include wallets in the pool" })).toBeChecked();
  });

  it("toggles when clicked and reports the new state", () => {
    const onChange = vi.fn();
    render(<Checkbox id="c" label="Skip" onChange={onChange} />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(onChange).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("shows a half-checked state without changing what it reports", () => {
    const { rerender } = render(
      <Checkbox id="c" aria-label="All" checked={false} indeterminate onChange={() => undefined} />,
    );
    const box = screen.getByRole("checkbox") as HTMLInputElement;
    expect(box.indeterminate).toBe(true);
    expect(box).not.toBeChecked();
    rerender(<Checkbox id="c" aria-label="All" checked={false} onChange={() => undefined} />);
    expect(box.indeterminate).toBe(false);
  });

  it("follows the checked prop when it is controlled", () => {
    const { rerender } = render(
      <Checkbox id="c" label="Skip" checked={false} onChange={() => undefined} />,
    );
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    rerender(<Checkbox id="c" label="Skip" checked onChange={() => undefined} />);
    expect(screen.getByRole("checkbox")).toBeChecked();
  });

  it("is a bare checkbox named by aria-label when it has no visible label", () => {
    render(<Checkbox id="all" aria-label="Select all" />);
    expect(screen.getByRole("checkbox", { name: "Select all" })).toBeInTheDocument();
  });

  it("can be disabled", () => {
    render(<Checkbox id="c" label="Skip" disabled />);
    expect(screen.getByRole("checkbox")).toBeDisabled();
  });
});

describe("RadioGroup", () => {
  const group = (props: { value?: string; onChange?: (value: string) => void } = {}) => (
    <RadioGroup name="side" label="Side" {...props}>
      <Radio value="buy" label="Buy" />
      <Radio value="sell" label="Sell" />
      <Radio value="hold" label="Hold" disabled />
    </RadioGroup>
  );

  it("is a radio group named by its label, with one radio per option sharing the name", () => {
    render(group());
    const radios = screen.getAllByRole("radio");
    expect(screen.getByRole("radiogroup", { name: "Side" })).toBeInTheDocument();
    expect(radios.map((radio) => radio.getAttribute("name"))).toEqual(["side", "side", "side"]);
    expect(screen.getByRole("radio", { name: "Buy" })).toHaveAttribute("value", "buy");
  });

  it("selects one option at a time and reports the value", () => {
    const onChange = vi.fn();
    render(group({ onChange }));
    fireEvent.click(screen.getByRole("radio", { name: "Buy" }));
    fireEvent.click(screen.getByRole("radio", { name: "Sell" }));
    expect(screen.getByRole("radio", { name: "Sell" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Buy" })).not.toBeChecked();
    expect(onChange).toHaveBeenLastCalledWith("sell");
  });

  it("follows the value prop when it is controlled", () => {
    const { rerender } = render(group({ value: "buy" }));
    expect(screen.getByRole("radio", { name: "Buy" })).toBeChecked();
    rerender(group({ value: "sell" }));
    expect(screen.getByRole("radio", { name: "Sell" })).toBeChecked();
  });

  it("can disable one option", () => {
    render(group());
    expect(screen.getByRole("radio", { name: "Hold" })).toBeDisabled();
  });
});
