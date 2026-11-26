import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createStubProxies, StubProxyBook } from "../../core/stub/stub-proxies";
import { useNewProxy } from "./use-new-proxy";

describe("useNewProxy under StrictMode (Q84)", () => {
  it("takes the answer of the core after the double mount", async () => {
    const service = createStubProxies(new StubProxyBook());
    const onSaved = vi.fn();
    const { result } = renderHook(() => useNewProxy(service, "farm014", undefined, onSaved), {
      reactStrictMode: true,
    });
    act(() => {
      result.current.edit("host", "198.51.100.77");
      result.current.edit("port", "1080");
    });
    act(() => result.current.submit());
    await waitFor(() => expect(result.current.phase).toEqual({ kind: "ok", replyMs: 182 }));
    act(() => result.current.submit());
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("p5"));
  });
});
