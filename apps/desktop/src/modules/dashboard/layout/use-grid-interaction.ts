import {
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { measure, type Positions, play } from "./flip";
import { announceStep, keyStep } from "./keyboard";
import type { LayoutItem } from "./layout-engine";
import {
  type DragMode,
  type DragSession,
  dragStep,
  shownDuringDrag,
  startDrag,
} from "./pointer-drag";

// The handles of the dashboard grid (B02 for B05): drag by the move handle, resize by the corner handle, arrows
// and Shift+arrows on the move handle, a ghost cell while dragging, a live text after a keyboard step, and FLIP
// of the widgets whenever the layout changes. The screen draws the grid; this hook gives it the props.

interface Options {
  items: LayoutItem[];
  onChange: (items: LayoutItem[]) => void;
  grid: RefObject<HTMLElement | null>;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

export interface GridInteraction {
  /** The layout to draw now (the drag's preview while dragging). */
  items: LayoutItem[];
  ghost: LayoutItem | null;
  dragging: string | null;
  /** For an `aria-live` region: what the last keyboard step did. */
  live: string;
  gripProps: (id: string) => {
    onPointerDown: (e: PointerEvent<HTMLElement>) => void;
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  };
  resizeProps: (id: string) => { onPointerDown: (e: PointerEvent<HTMLElement>) => void };
}

function useFlip(
  grid: RefObject<HTMLElement | null>,
  items: LayoutItem[],
  skip: string | null,
): void {
  const before = useRef<Positions | null>(null);
  const key = JSON.stringify(items);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the layout's text is what changes the positions
  useLayoutEffect(() => {
    const el = grid.current;
    if (!el) return;
    if (before.current) play(el, before.current, skip);
    before.current = measure(el);
  }, [key, grid, skip]);
}

function useDragEnd(active: boolean, end: () => void, step: (x: number, y: number) => void) {
  useEffect(() => {
    if (!active) return;
    const move = (e: globalThis.PointerEvent) => step(e.clientX, e.clientY);
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", end);
    document.addEventListener("pointercancel", end);
    return () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", end);
      document.removeEventListener("pointercancel", end);
    };
  }, [active, end, step]);
}

export function useGridInteraction({ items, onChange, grid, t }: Options): GridInteraction {
  const session = useRef<DragSession | null>(null);
  const [preview, setPreview] = useState<LayoutItem[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [live, setLive] = useState("");
  const shown = shownDuringDrag(preview ?? items, dragging ? session.current : null);
  useFlip(grid, shown, dragging && session.current?.mode === "move" ? dragging : null);

  const step = (x: number, y: number) => {
    const d = session.current;
    const next = d && dragStep(d, x, y);
    if (next) setPreview(next);
  };
  const end = () => {
    const d = session.current;
    if (!d) return;
    session.current = null;
    d.tile.style.transform = "";
    setPreview(null);
    setDragging(null);
    if (d.next && d.last !== `${d.it.x},${d.it.y},${d.it.w},${d.it.h}`) onChange(d.next);
  };
  useDragEnd(dragging !== null, end, step);

  const begin = (mode: DragMode, id: string) => (e: PointerEvent<HTMLElement>) => {
    const tile = e.currentTarget.closest<HTMLElement>("[data-widget]");
    if (!grid.current || !tile) return;
    session.current = startDrag(mode, grid.current, tile, items, {
      id,
      x: e.clientX,
      y: e.clientY,
    });
    if (!session.current) return;
    tile.setPointerCapture?.(e.pointerId);
    setDragging(id);
    e.preventDefault();
  };
  const key = (id: string) => (e: KeyboardEvent<HTMLElement>) => {
    const next = keyStep(items, id, e);
    const it = next?.find((i) => i.id === id);
    if (!next || !it) return;
    e.preventDefault();
    onChange(next);
    setLive(announceStep(t, it, e.shiftKey));
  };

  const ghost = dragging ? ((preview ?? items).find((i) => i.id === dragging) ?? null) : null;
  return {
    items: shown,
    ghost,
    dragging,
    live,
    gripProps: (id) => ({ onPointerDown: begin("move", id), onKeyDown: key(id) }),
    resizeProps: (id) => ({ onPointerDown: begin("resize", id) }),
  };
}
