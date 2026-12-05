import type { IconName } from "../../ui/Icon";

/** The sections of the settings in the order of the reference (prototype `SECTIONS`), each with its icon. */
export const SECTIONS = [
  { id: "general", icon: "sliders" },
  { id: "networks", icon: "link" },
  { id: "sources", icon: "wifi" },
  { id: "exchanges", icon: "exchanges" },
  { id: "proxies", icon: "globe" },
  { id: "data", icon: "download" },
  { id: "security", icon: "shield" },
  { id: "about", icon: "info" },
] as const satisfies readonly { id: string; icon: IconName }[];

export type SectionId = (typeof SECTIONS)[number]["id"];

/** Every section opens since O02 (the last one, «Data»). */
export const LIVE_SECTIONS: readonly SectionId[] = SECTIONS.map((section) => section.id);

/** The section of a path's tab: the general one for none or an unknown tab. */
export function sectionOf(tab: string | undefined): SectionId {
  return LIVE_SECTIONS.find((id) => id === tab) ?? "general";
}

/** The path of a section: the general one is the bare path. */
export function sectionPath(id: SectionId): string {
  return id === "general" ? "/settings" : `/settings/${id}`;
}
