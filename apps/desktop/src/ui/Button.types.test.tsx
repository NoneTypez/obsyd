import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "./Button";

// These are compile-time checks: `tsc -b` fails the build if a @ts-expect-error line stops being an error.
describe("Button types", () => {
  it("does not compile an icon-only button without an accessible name", () => {
    const view = render(
      <>
        {/* @ts-expect-error an icon-only button needs an aria-label */}
        <Button iconOnly icon="more" />
        {/* @ts-expect-error an icon-only button needs an icon */}
        <Button iconOnly aria-label="More actions" />
        {/* @ts-expect-error a button with text and no icon-only flag needs children */}
        <Button kind="primary" />
      </>,
    );
    expect(view.container).toBeDefined();
  });

  it("compiles the normal forms", () => {
    const view = render(
      <>
        <Button kind="primary" icon="runs">
          Start run
        </Button>
        <Button iconOnly icon="more" aria-label="More actions" kind="ghost" />
      </>,
    );
    expect(view.container.querySelectorAll("button")).toHaveLength(2);
  });
});
