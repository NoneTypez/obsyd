import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useKeepInWindow } from "./placement";

/** A placed menu: its wrapper reports `rects` one after another (the last one stays). */
function placed(rects: DOMRect[]) {
  const wrapper = document.createElement("div");
  wrapper.style.transform = "translate(1175px, 149px)";
  const node = document.createElement("div");
  wrapper.append(node);
  let call = 0;
  wrapper.getBoundingClientRect = () => rects[Math.min(call++, rects.length - 1)] as DOMRect;
  return node;
}

const rect = (left: number, top: number) => new DOMRect(left, top, 232, 163);

describe("keeping a menu inside the window", () => {
  it("measures again a frame later when the layout lagged behind the placement (E02)", async () => {
    const keep = renderHook(() => useKeepInWindow(8)).result.current;
    const node = placed([rect(0, -326), rect(600, 149)]);
    keep(node);
    expect(node.style.translate).toBe("8px 334px");
    await waitFor(() => expect(node.style.translate).toMatch(/^0px( 0px)?$/));
  });

  it("keeps a real shift", async () => {
    const keep = renderHook(() => useKeepInWindow(8)).result.current;
    // jsdom has a window of 1024 × 768.
    const node = placed([rect(900, 149)]);
    keep(node);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(node.style.translate).toMatch(/^-116px( 0px)?$/);
  });
});
