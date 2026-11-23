import type { KeyboardEvent } from "react";

/**
 * Shift+F10 and the Menu key open the context menu of the focused row, as in the reference. Windows does this
 * for a page itself, macOS does not, so the row asks for the same menu a right click would: it sends the
 * `contextmenu` event from the focused control, just below it.
 */
export function openRowMenuOnKey(event: KeyboardEvent<HTMLElement>): void {
  const wanted = event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);
  const target = event.target as HTMLElement;
  // A menu drawn in a portal is a React child of the row but not a DOM child: its keys are not ours.
  if (!wanted || !event.currentTarget.contains(target)) return;
  event.preventDefault();
  const box = target.getBoundingClientRect();
  target.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: box.left,
      clientY: box.bottom,
    }),
  );
}

/** The «⋯» button of a drawn row: where the focus returns when a dialog opened from the row's menu closes. */
export function rowMenuButton(rowId: string): HTMLElement | null {
  for (const row of document.querySelectorAll<HTMLElement>("tr[data-id]")) {
    if (row.dataset.id === rowId)
      return row.querySelector<HTMLElement>('button[aria-haspopup="menu"]');
  }
  return null;
}
