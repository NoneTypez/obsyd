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

/** The sections that open; the others are drawn without an action until their task (S04–S06, O02; Q55). */
export const LIVE_SECTIONS: readonly SectionId[] = [
  "general",
  "networks",
  "sources",
  "exchanges",
  "proxies",
  "security",
  "about",
];

/** The section of a path's tab: the general one for none, an unknown tab or one of a later task. */
export function sectionOf(tab: string | undefined): SectionId {
  return LIVE_SECTIONS.find((id) => id === tab) ?? "general";
}

/** The path of a section: the general one is the bare path. */
export function sectionPath(id: SectionId): string {
  return id === "general" ? "/settings" : `/settings/${id}`;
}
