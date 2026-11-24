import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { stubProfiles } from "../testing";
import { useDeletion } from "./use-deletion";

describe("the deletion summary of the dialog (P02)", () => {
  it("keeps the core's answer in the StrictMode dev window (Q84)", async () => {
    const service = stubProfiles("selected");
    const ids = ["farm014", "farm007", "farm022"];
    const { result } = renderHook(() => useDeletion(service, ids), { reactStrictMode: true });
    await waitFor(() => expect(result.current).not.toBeNull());
    expect(result.current).toEqual({
      profiles: 3,
      wallets: 9,
      accounts: 12,
      passwords: 8,
      tokens: 4,
    });
  });
});
