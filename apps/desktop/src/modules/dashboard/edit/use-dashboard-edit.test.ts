import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { DashboardService, LayoutItem } from "../../../core/dashboard-service";
import { parseDevParams } from "../../../core/stub/dev-params";
import { createStubDashboard } from "../../../core/stub/stub-dashboard";
import { useDashboardLayout } from "../layout/use-dashboard-layout";
import { defaultLayout } from "../layout/widget-specs";
import { type EditStart, useDashboardEdit } from "./use-dashboard-edit";

const strict = { reactStrictMode: true } as const;
const ids = (items: LayoutItem[] | null) => items?.map((i) => i.id) ?? [];

function setup(service: DashboardService, start?: EditStart) {
  return renderHook(() => {
    const layout = useDashboardLayout(service, false);
    return { layout, edit: useDashboardEdit(layout, start) };
  }, strict);
}

describe("the edit mode of the dashboard (DB-05)", () => {
  it("starts off, «Customize» turns it on and «Done» waits for the writes before it turns it off", async () => {
    let release: () => void = () => undefined;
    const kept: LayoutItem[][] = [];
    const base = createStubDashboard(parseDevParams(""));
    const service: DashboardService = {
      ...base,
      saveLayout: (items) =>
        new Promise((resolve) => {
          release = () => {
            kept.push(items);
            resolve(null);
          };
        }),
    };
    const view = setup(service);
    await waitFor(() => expect(view.result.current.layout.items).not.toBeNull());
    expect(view.result.current.edit.editing).toBe(false);
    act(() => view.result.current.edit.start());
    expect(view.result.current.edit.editing).toBe(true);

    act(() => view.result.current.edit.remove("stats"));
    expect(ids(view.result.current.layout.items)).not.toContain("stats");
    let done = false;
    act(() => {
      void view.result.current.edit.done().then(() => {
        done = true;
      });
    });
    await Promise.resolve();
    expect(done).toBe(false);
    expect(view.result.current.edit.editing).toBe(true);
    await act(async () => release());
    await waitFor(() => expect(view.result.current.edit.editing).toBe(false));
    expect(done).toBe(true);
    expect(ids(kept[0] ?? null)).not.toContain("stats");
  });

  it("removes, adds on the first free cell with the default size, resizes to a preset and resets", async () => {
    const service = createStubDashboard(parseDevParams(""));
    const view = setup(service, { editing: true });
    await waitFor(() => expect(view.result.current.layout.items).not.toBeNull());

    act(() => view.result.current.edit.remove("balance"));
    expect(ids(view.result.current.layout.items)).not.toContain("balance");
    act(() => view.result.current.edit.add("balance"));
    expect(view.result.current.layout.items?.find((i) => i.id === "balance")).toMatchObject({
      w: 6,
      h: 3,
    });
    act(() => view.result.current.edit.resize("balance", 12, 3));
    expect(view.result.current.layout.items?.find((i) => i.id === "balance")).toMatchObject({
      w: 12,
      h: 3,
    });
    act(() => view.result.current.edit.reset());
    expect(view.result.current.layout.items).toEqual(defaultLayout(false));
    await act(() => view.result.current.layout.settled());
    expect(await service.layout()).toBeNull();
  });

  it("lists in the gallery only the widgets that are not on the grid, in the order of the reference", async () => {
    const service = createStubDashboard(parseDevParams(""));
    const view = setup(service, { editing: true, gallery: true });
    await waitFor(() => expect(view.result.current.layout.items).not.toBeNull());
    expect(view.result.current.edit.gallery).toBe(true);
    expect(view.result.current.edit.missing).toEqual(["positions"]);
    act(() => view.result.current.edit.remove("top"));
    act(() => view.result.current.edit.remove("log"));
    expect(view.result.current.edit.missing).toEqual(["top", "positions", "log"]);
    act(() => view.result.current.edit.closeGallery());
    expect(view.result.current.edit.gallery).toBe(false);
    act(() => view.result.current.edit.openGallery());
    expect(view.result.current.edit.gallery).toBe(true);
  });
});
