import { useCallback, useState } from "react";
import { addWidget, removeWidget, resizeTo } from "../layout/layout-engine";
import type { DashboardLayout } from "../layout/use-dashboard-layout";
import { WIDGET_IDS } from "../layout/widget-specs";

// The edit mode of the dashboard (B05, DB-05, prototype `screens/dashboard.js` «edit actions»): «Customize» turns it
// on, every change goes through the B02 engine and is written by `useDashboardLayout` at once, «Done» turns it off
// once every write reached the core. The tiles keep their data: the mode changes only what is drawn around them.

/** How the screen opens (the reference states of the stub core). */
export interface EditStart {
  editing?: boolean;
  gallery?: boolean;
}

export interface DashboardEdit {
  editing: boolean;
  start: () => void;
  /** «Done»: waits for the writes, then leaves the edit mode. */
  done: () => Promise<void>;
  remove: (id: string) => void;
  add: (id: string) => void;
  resize: (id: string, w: number, h: number) => void;
  reset: () => void;
  /** The «Add widget» drawer. */
  gallery: boolean;
  openGallery: () => void;
  closeGallery: () => void;
  /** The widgets the gallery offers: not on the grid, in the order of the reference. */
  missing: string[];
}

export function useDashboardEdit(layout: DashboardLayout, start?: EditStart): DashboardEdit {
  const [editing, setEditing] = useState(start?.editing === true);
  const [gallery, setGallery] = useState(start?.gallery === true);
  const { items, set, settled } = layout;
  const change = useCallback(
    (next: (now: NonNullable<typeof items>) => NonNullable<typeof items>) => {
      if (items) set(next(items));
    },
    [items, set],
  );
  const done = useCallback(async () => {
    await settled();
    setEditing(false);
  }, [settled]);
  const onGrid = new Set(items?.map((i) => i.id) ?? []);
  return {
    editing,
    start: () => setEditing(true),
    done,
    remove: (id) => change((now) => removeWidget(now, id)),
    add: (id) => change((now) => addWidget(now, id)),
    resize: (id, w, h) => change((now) => resizeTo(now, id, w, h)),
    reset: layout.reset,
    gallery,
    openGallery: () => setGallery(true),
    closeGallery: () => setGallery(false),
    missing: WIDGET_IDS.filter((id) => !onGrid.has(id)),
  };
}
