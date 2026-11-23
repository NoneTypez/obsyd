import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { ServicesProvider } from "../../core/services";
import type { TransfersService, TransferTargets } from "../../core/transfers-service";
import { targetsKey, useTransferTargets } from "./use-transfer-targets";

const answer = (id: string): TransferTargets => ({
  deposit: [{ id, name: id, state: "ok", missing: 0 }],
  withdraw: [],
});

function setup(targets: TransfersService["targets"]) {
  const service = { targets } as unknown as TransfersService;
  const wrapper = (props: { children: ReactNode }) => (
    <ServicesProvider services={{ transfers: service }}>{props.children}</ServicesProvider>
  );
  return renderHook(() => useTransferTargets(), { wrapper });
}

describe("useTransferTargets: what the submenus of a row menu show (W09)", () => {
  it("asks the core for the wallets of a menu and keeps the answer under their key", async () => {
    const targets = vi.fn(async () => answer("binance"));
    const { result } = setup(targets);
    expect(result.current.of(targetsKey(["w1", "w0"]))).toBeUndefined();
    act(() => result.current.ask(["w1", "w0"]));
    await waitFor(() =>
      expect(result.current.of(targetsKey(["w0", "w1"]))).toEqual(answer("binance")),
    );
    expect(targets).toHaveBeenCalledWith(["w1", "w0"]);
    // Another set of wallets is another question: nothing to show until it is asked.
    expect(result.current.of(targetsKey(["w0"]))).toBeUndefined();
  });

  it("drops an answer that comes after a later question", async () => {
    const waits: ((value: TransferTargets) => void)[] = [];
    const targets = vi.fn(() => new Promise<TransferTargets>((resolve) => waits.push(resolve)));
    const { result } = setup(targets);
    act(() => result.current.ask(["w0"]));
    act(() => result.current.ask(["w1"]));
    await act(async () => {
      waits[1]?.(answer("bybit"));
      waits[0]?.(answer("binance"));
    });
    expect(result.current.of(targetsKey(["w1"]))).toEqual(answer("bybit"));
    expect(result.current.of(targetsKey(["w0"]))).toBeUndefined();
  });

  it("shows nothing when the core refuses or there is no core", async () => {
    const { result } = setup(vi.fn(() => Promise.reject("Locked")));
    act(() => result.current.ask(["w0"]));
    await act(async () => undefined);
    expect(result.current.of(targetsKey(["w0"]))).toBeUndefined();
  });
});
