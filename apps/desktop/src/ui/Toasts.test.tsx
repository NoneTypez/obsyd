import { act, screen } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it } from "vitest";
import { ToastProvider, useToasts } from "./Toasts";
import { renderUi } from "./testing";

function Twice(props: { seen: unknown[] }) {
  const { show } = useToasts();
  props.seen.push(show);
  useEffect(() => {
    show({ kind: "success", title: "One", text: "first" });
    show({ kind: "error", title: "Two", text: "second" });
  }, [show]);
  return null;
}

describe("the toasts", () => {
  it("shows two toasts asked in one tick, and `show` stays the same function", async () => {
    const seen: unknown[] = [];
    await act(async () => {
      renderUi(
        <ToastProvider>
          <Twice seen={seen} />
        </ToastProvider>,
      );
    });
    expect(screen.getAllByRole("status")).toHaveLength(2);
    expect(new Set(seen).size).toBe(1);
  });
});
