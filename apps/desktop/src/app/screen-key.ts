/**
 * What makes a screen new for its soft entry (C06): its path without the tab a card names (`:tab?`, E03, P03).
 * Choosing a tab keeps the screen, so the focus stays on the tab and the page keeps its data; the panel of the new
 * tab enters on its own (`ui/Tabs`).
 */
export function screenKey(pathname: string, params: Record<string, string | undefined>): string {
  const tab = params.tab;
  if (!tab) return pathname;
  const suffix = `/${tab}`;
  return pathname.endsWith(suffix) ? pathname.slice(0, -suffix.length) : pathname;
}
