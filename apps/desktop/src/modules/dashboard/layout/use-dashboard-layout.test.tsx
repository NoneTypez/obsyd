import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DashboardService } from "../../../core/dashboard-service";
import { parseDevParams } from "../../../core/stub/dev-params";
import { createStubDashboard } from "../../../core/stub/stub-dashboard";
import { resizeTo } from "./layout-engine";
import { useDashboardLayout } from "./use-dashboard-layout";
import { defaultLayout } from "./widget-specs";

const strict = { reactStrictMode: true } as const;
const balance = (items: { id: string; w: number; h: number }[] | null) =>
  items?.find((i) => i.id === "balance");

describe("the dashboard layout kept by the core", () => {
  it("draws the default layout when nothing is kept, the futures one with positions", async () => {
    const service = createStubDashboard(parseDevParams(""));
    const plain = renderHook(() => useDashboardLayout(service, false), strict);
    await waitFor(() => expect(plain.result.current.items).toEqual(defaultLayout(false)));
    const futures = renderHook(() => useDashboardLayout(service, true), strict);
    await waitFor(() => expect(futures.result.current.items).toEqual(defaultLayout(true)));
  });

  it("5. keeps a layout over a restart and resets to the default (interact.mjs)", async () => {
    const service = createStubDashboard(parseDevParams(""));
    const first = renderHook(() => useDashboardLayout(service, false), strict);
    await waitFor(() => expect(first.result.current.items).not.toBeNull());
    act(() =>
      first.result.current.set(resizeTo(first.result.current.items ?? [], "balance", 8, 3)),
    );
    expect(balance(first.result.current.items)).toMatchObject({ w: 8, h: 3 });
    await act(() => first.result.current.settled());
    first.unmount();

    const again = renderHook(() => useDashboardLayout(service, false), strict);
    await waitFor(() => expect(balance(again.result.current.items)).toMatchObject({ w: 8, h: 3 }));
    act(() => again.result.current.reset());
    expect(balance(again.result.current.items)).toMatchObject({ w: 6, h: 3 });
    await act(() => again.result.current.settled());
    expect(await service.layout()).toBeNull();
  });

  it("writes only the latest of quick changes, in order", async () => {
    const saved: number[] = [];
    let release: () => void = () => undefined;
    const service: DashboardService = {
      layout: async () => null,
      saveLayout: vi.fn(async (items) => {
        saved.push(balance(items)?.w ?? 0);
        if (saved.length === 1) await new Promise<void>((ok) => (release = ok));
        return null;
      }),
      resetLayout: async () => null,
      overview: () => new Promise(() => undefined),
    };
    const { result } = renderHook(() => useDashboardLayout(service, false), strict);
    await waitFor(() => expect(result.current.items).not.toBeNull());
    for (const w of [8, 12, 5])
      act(() => result.current.set(resizeTo(result.current.items ?? [], "balance", w, 3)));
    release();
    await act(() => result.current.settled());
    expect(saved).toEqual([8, 5]);
  });

  it("keeps the layout on screen and tells a refused write", async () => {
    const service: DashboardService = {
      layout: async () => null,
      saveLayout: async () => Promise.reject({ kind: "Storage" }),
      resetLayout: async () => null,
      overview: () => new Promise(() => undefined),
    };
    const { result } = renderHook(() => useDashboardLayout(service, false), strict);
    await waitFor(() => expect(result.current.items).not.toBeNull());
    act(() => result.current.set(resizeTo(result.current.items ?? [], "balance", 8, 3)));
    await act(() => result.current.settled());
    expect(result.current.saveFailed).toBe(true);
    expect(balance(result.current.items)).toMatchObject({ w: 8 });
  });

  it("draws the default layout when the core cannot be read, or without a core", async () => {
    const broken: DashboardService = {
      layout: async () => Promise.reject({ kind: "Locked" }),
      saveLayout: async () => null,
      resetLayout: async () => null,
      overview: () => new Promise(() => undefined),
    };
    const read = renderHook(() => useDashboardLayout(broken, false), strict);
    await waitFor(() => expect(read.result.current.items).toEqual(defaultLayout(false)));
    const none = renderHook(() => useDashboardLayout(undefined, false), strict);
    await waitFor(() => expect(none.result.current.items).toEqual(defaultLayout(false)));
  });
});
