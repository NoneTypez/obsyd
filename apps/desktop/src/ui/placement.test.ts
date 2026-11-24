import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useKeepInWindow } from "./placement";

/**
 * A menu placed by Radix at `transform` (232 × 163); its wrapper's layout reports `rects` one after another (the
 * last one stays), so a layout that lags behind the placement can be played.
 */
function placed(transform: string, rects: DOMRect[]) {
  const wrapper = document.createElement("div");
  wrapper.style.transform = transform;
  Object.defineProperty(wrapper, "offsetWidth", { value: 232 });
  Object.defineProperty(wrapper, "offsetHeight", { value: 163 });
  const node = document.createElement("div");
  wrapper.append(node);
  let call = 0;
  wrapper.getBoundingClientRect = () => rects[Math.min(call++, rects.length - 1)] as DOMRect;
  return { node, wrapper };
}

const rect = (left: number, top: number) => new DOMRect(left, top, 232, 163);
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

describe("keeping a menu inside the window", () => {
  it("places by the position Radix wrote, though the layout still shows the parked wrapper (E02, E08)", async () => {
    const keep = renderHook(() => useKeepInWindow(8)).result.current;
    // The layout lagged more than a frame: one shot in ten put the row menu 334 px lower (Q81 п. 8).
    const { node } = placed("translate(600px, 149px)", [rect(0, -326)]);
    keep(node);
    await settle();
    expect(node.style.translate).toMatch(/^0px( 0px)?$/);
  });

  it("keeps a real shift", async () => {
    const keep = renderHook(() => useKeepInWindow(8)).result.current;
    // jsdom has a window of 1024 × 768.
    const { node } = placed("translate(900px, 149px)", [rect(900, 149)]);
    keep(node);
    await settle();
    expect(node.style.translate).toMatch(/^-116px( 0px)?$/);
  });

  it("waits while the wrapper is parked and places it once Radix writes the position", async () => {
    const keep = renderHook(() => useKeepInWindow(8)).result.current;
    const { node, wrapper } = placed("translate(0, -200%)", [rect(0, -326)]);
    keep(node);
    wrapper.style.transform = "translate(900px, 700px)";
    await waitFor(() => expect(node.style.translate).toBe("-116px -103px"));
  });

  it("measures the layout when the position is not a plain translate", async () => {
    const keep = renderHook(() => useKeepInWindow(8)).result.current;
    const { node } = placed("", [rect(0, -326), rect(600, 149)]);
    keep(node);
    await waitFor(() => expect(node.style.translate).toMatch(/^0px( 0px)?$/));
  });
});
