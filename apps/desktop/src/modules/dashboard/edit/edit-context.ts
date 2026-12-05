import { createContext, useContext } from "react";
import type { WidgetEdit } from "./EditTools";

/**
 * The handles of each widget while the dashboard is edited (B05): the grid provides them, every widget frame reads its
 * own by id, so the tiles of B03–B04 need no prop for it. `null` outside the edit mode.
 */
export const EditContext = createContext<((id: string) => WidgetEdit) | null>(null);

export function useWidgetEdit(id: string): WidgetEdit | null {
  return useContext(EditContext)?.(id) ?? null;
}
