import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NOTES_DELAY_MS, useNotes } from "./useNotes";

function setup(initial = "", save = vi.fn(() => Promise.resolve(null))) {
  const view = renderHook(() => useNotes(save, initial), { reactStrictMode: true });
  return { save, ...view };
}

describe("notes saved as typed (P03, J03)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("starts saved, or empty without notes", () => {
    expect(setup("Season 2").result.current.status).toBe("saved");
    expect(setup("").result.current.status).toBe("empty");
  });

  it("saves once the typing stops, the last text only", async () => {
    const { save, result } = setup();
    act(() => result.current.change("Keep"));
    act(() => result.current.change("Keep bridge volume"));
    expect(result.current.status).toBe("pending");
    await act(async () => vi.advanceTimersByTimeAsync(NOTES_DELAY_MS));
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith("Keep bridge volume");
    expect(result.current.status).toBe("saved");
  });

  it("saves at once when the field is left, and not again after the delay", async () => {
    const { save, result } = setup("a");
    act(() => result.current.change("ab"));
    await act(async () => result.current.flush());
    expect(save).toHaveBeenCalledWith("ab");
    await act(async () => vi.advanceTimersByTimeAsync(NOTES_DELAY_MS));
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("does not save a field left unchanged", async () => {
    const { save, result } = setup("a");
    await act(async () => result.current.flush());
    expect(save).not.toHaveBeenCalled();
  });

  it("says so when the core refuses, and saves again on the next change", async () => {
    const save = vi.fn().mockRejectedValueOnce("Storage").mockResolvedValue(null);
    const { result } = setup("", save);
    act(() => result.current.change("x"));
    await act(async () => vi.advanceTimersByTimeAsync(NOTES_DELAY_MS));
    expect(result.current.status).toBe("failed");
    act(() => result.current.change("xy"));
    await act(async () => vi.advanceTimersByTimeAsync(NOTES_DELAY_MS));
    expect(result.current.status).toBe("saved");
  });

  it("is empty again once the notes are cleared and saved", async () => {
    const { result } = setup("a");
    act(() => result.current.change(""));
    await act(async () => vi.advanceTimersByTimeAsync(NOTES_DELAY_MS));
    expect(result.current.status).toBe("empty");
  });
});
