import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RevealedKey } from "../core/bindings";
import { useSecretReveal } from "./useSecretReveal";

const SHOWN: RevealedKey = { id: 7, value: "fictional-shown-0001", hideAfterMs: 20_000 };

function setup(
  reveal: (password: string) => Promise<RevealedKey>,
  start?: { password: string; shownFor: number },
) {
  let expire: ((id: number) => void) | undefined;
  const onExpired = vi.fn((listener: (id: number) => void) => {
    expire = listener;
    return () => undefined;
  });
  const onHidden = vi.fn();
  const hook = renderHook(() => useSecretReveal({ reveal, onExpired, start, onHidden }), {
    reactStrictMode: true,
  });
  return { hook, onHidden, expire: (id: number) => expire?.(id) };
}

afterEach(() => vi.useRealTimers());

describe("useSecretReveal (W05, P04)", () => {
  it("asks for the password, then keeps the value with its seconds", async () => {
    const reveal = vi.fn().mockResolvedValue(SHOWN);
    const { hook } = setup(reveal);
    expect(hook.result.current.step).toEqual({ kind: "ask", busy: false });
    await act(() => hook.result.current.submit("fictional-pass-1234"));
    expect(reveal).toHaveBeenCalledWith("fictional-pass-1234");
    expect(hook.result.current.step).toEqual({
      kind: "shown",
      id: 7,
      value: SHOWN.value,
      left: 20,
      total: 20,
    });
  });

  it("names a wrong password apart from any other refusal", async () => {
    const reveal = vi.fn().mockRejectedValueOnce("WrongPassword").mockRejectedValueOnce("Storage");
    const { hook } = setup(reveal);
    await act(() => hook.result.current.submit("x"));
    expect(hook.result.current.step).toEqual({ kind: "ask", busy: false, error: "password" });
    await act(() => hook.result.current.submit("x"));
    expect(hook.result.current.step).toEqual({ kind: "ask", busy: false, error: "failed" });
  });

  it("hides the value when the core says its record expired", async () => {
    const { hook, onHidden, expire } = setup(vi.fn().mockResolvedValue(SHOWN));
    await act(() => hook.result.current.submit("p"));
    act(() => expire(8));
    expect(onHidden).not.toHaveBeenCalled();
    act(() => expire(7));
    expect(onHidden).toHaveBeenCalled();
  });

  it("counts the seconds down and hides the value at zero", async () => {
    vi.useFakeTimers();
    const { hook, onHidden } = setup(vi.fn().mockResolvedValue({ ...SHOWN, hideAfterMs: 2_000 }));
    await act(() => hook.result.current.submit("p"));
    act(() => vi.advanceTimersByTime(1_000));
    expect(hook.result.current.step).toMatchObject({ left: 1 });
    act(() => vi.advanceTimersByTime(1_000));
    expect(onHidden).toHaveBeenCalled();
  });

  it("reveals a reference state once and stands still at its seconds", async () => {
    const reveal = vi.fn().mockResolvedValue(SHOWN);
    const { hook } = setup(reveal, { password: "fictional-pass-1234", shownFor: 24 });
    await waitFor(() =>
      expect(hook.result.current.step).toMatchObject({ kind: "shown", left: 24 }),
    );
    expect(reveal).toHaveBeenCalledTimes(1);
  });
});
