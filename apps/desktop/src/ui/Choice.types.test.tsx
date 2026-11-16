import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Checkbox } from "./Checkbox";
import { Radio, RadioGroup } from "./Radio";

// Compile-time checks: `tsc -b` fails if a @ts-expect-error line stops being an error.
describe("Choice types", () => {
  it("does not compile a radio group without a name", () => {
    const view = render(
      <>
        {/* @ts-expect-error a radio group needs a name */}
        <RadioGroup label="Side">
          <Radio value="buy" label="Buy" />
        </RadioGroup>
        {/* @ts-expect-error a radio group needs a label */}
        <RadioGroup name="side">
          <Radio value="buy" label="Buy" />
        </RadioGroup>
      </>,
    );
    expect(view.container).toBeDefined();
  });

  it("does not compile a checkbox with neither a label nor an aria-label", () => {
    const view = render(
      <>
        {/* @ts-expect-error a bare checkbox needs an aria-label */}
        <Checkbox id="x" />
        <Checkbox id="y" label="Fine" />
        <Checkbox id="z" aria-label="Fine too" />
      </>,
    );
    expect(view.container.querySelectorAll("input")).toHaveLength(3);
  });
});
