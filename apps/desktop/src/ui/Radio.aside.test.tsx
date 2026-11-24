import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Radio, RadioGroup } from "./Radio";

describe("a radio group whose question the dialog body asks (P02)", () => {
  it("names the group without drawing its label, and ends a row with a quiet count", () => {
    render(
      <RadioGroup name="g" label="Move to group" labelHidden defaultValue="main">
        <Radio value="" label="No group" />
        <Radio value="main" label="Main farm" aside="20" />
      </RadioGroup>,
    );
    expect(screen.getByRole("radiogroup", { name: "Move to group" })).toBeInTheDocument();
    expect(screen.queryByText("Move to group")).toBeNull();
    expect(screen.getByRole("radio", { name: /Main farm/ })).toBeChecked();
    expect(screen.getByText("20")).toBeInTheDocument();
  });
});
