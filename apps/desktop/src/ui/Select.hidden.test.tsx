import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SelectMenu } from "./SelectMenu";

describe("a choice field whose row names it (S04)", () => {
  it("names the button without drawing its label", () => {
    render(
      <SelectMenu
        id="lock"
        label="Lock after"
        labelHidden
        value="15"
        options={[
          { value: "5", label: "5 min" },
          { value: "15", label: "15 min" },
        ]}
        onChange={() => undefined}
      />,
    );
    expect(screen.getByRole("button", { name: "Lock after" })).toHaveTextContent("15 min");
    expect(screen.queryByText("Lock after")).toBeNull();
  });
});
