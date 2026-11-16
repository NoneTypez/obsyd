import type { IconName } from "../ui/Icon";

// The nine sections of the application, in the order of the rail (the settings sit at its bottom).
export const SECTION_IDS = [
  "dashboard",
  "profiles",
  "wallets",
  "exchanges",
  "projects",
  "runs",
  "plugins",
  "log",
  "settings",
] as const;

export type SectionId = (typeof SECTION_IDS)[number];

export const sectionPath = (id: SectionId): string => `/${id}`;

/** The icon of a section has the name of the section. */
export const sectionIcon = (id: SectionId): IconName => id;

/** The catalog key of the section name: the rail label, the tooltip and the page title. */
export const sectionTitleKey = (id: SectionId): string => `shell.nav.${id}`;

export const isSectionId = (value: string | undefined): value is SectionId =>
  SECTION_IDS.some((id) => id === value);
