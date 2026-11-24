import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  AddressFileInfo,
  DepositAddressList,
  DepositsService,
} from "../../../../core/deposits-service";
import { useAddresses } from "./use-addresses";
import { useCsv } from "./use-csv";

// `pnpm tauri dev` renders under StrictMode (mount, cleanup, mount): the tab and the CSV dialog must still take
// the answers of the core (Q84, found in the real window).
// RTL runs the effects twice only with its own option: a <StrictMode> wrapper around the hook does not.
const strict = { reactStrictMode: true } as const;

describe("the deposit addresses tab under StrictMode (the dev window)", () => {
  it("the tab shows the list the core returns", async () => {
    const list = { rows: [] } as unknown as DepositAddressList;
    const service = { list: vi.fn(async () => list) } as unknown as DepositsService;
    const { result } = renderHook(() => useAddresses(service, "binance"), strict);
    await waitFor(() => expect(result.current.load).toEqual({ kind: "ready", list }));
  });

  it("the CSV dialog shows the file chosen in the core's Open dialog", async () => {
    const file = { name: "addresses.csv", lines: 4 } as AddressFileInfo;
    const service = { pickFile: vi.fn(async () => file) } as unknown as DepositsService;
    const { result } = renderHook(
      () => useCsv({ service, exchange: "binance", onImported: () => {} }),
      strict,
    );
    await act(async () => {
      await result.current.pick();
    });
    expect(result.current.step).toEqual({ kind: "selected", file });
  });
});
