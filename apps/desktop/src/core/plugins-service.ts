import type {
  CheckedPackage,
  ManifestRule,
  PackageProblem_Serialize,
  PluginCheck_Serialize,
  PluginError_Serialize,
  PluginFolderInfo,
  PluginInstalled,
  PluginKind,
  PluginPage_Serialize,
  PluginProject,
  PluginRequest,
  PluginRow_Serialize,
  PluginRun_Serialize,
  PluginRunStatus,
  ProblemCode,
} from "./bindings";

export type {
  CheckedPackage,
  ManifestRule,
  PluginFolderInfo,
  PluginInstalled,
  PluginKind,
  PluginProject,
  PluginRequest,
  PluginRunStatus,
  ProblemCode,
};
/** One installed plugin: the whole code hash, what its manifest says, the projects whose tasks use it. */
export type PluginRow = PluginRow_Serialize;
/** The page of one plugin (PL05): the manifest's entry, the projects that use it, its five newest runs. */
export type PluginPage = PluginPage_Serialize;
/** One run of the plugin: its project, start, status and signatures against the limit of actions. */
export type PluginRun = PluginRun_Serialize;
/** A problem of the package check (ADR 0081 p. 3): `file` is a file inside the package, never a place on the disk. */
export type PackageProblem = PackageProblem_Serialize;
/** Passed (the manifest and the whole hash), refused with its problems, or a hash that is not the entered one. */
export type PluginCheck = PluginCheck_Serialize;
/** A refusal of the core: a word, or the problems of a package. */
export type PluginError = PluginError_Serialize;

/**
 * The plugins of the vault (PL-01, PL-03, PL-04, PL04, ADR 0083). The core shows the system "Choose folder" dialog
 * and keeps the path; the window never sends or gets one. The install takes no argument: the core installs exactly
 * the code whose hash passed the last check, so a folder changed in between is refused (`Changed`).
 */
export interface PluginsService {
  list: () => Promise<PluginRow[]>;
  /** The rest of the card of one plugin; `UnknownPlugin` for one that is gone. */
  page: (pluginId: string) => Promise<PluginPage>;
  /** The system dialog; `null` when it was closed (nothing changes). A new folder drops an earlier check. */
  pickFolder: () => Promise<PluginFolderInfo | null>;
  /** The check of the chosen folder (nothing written), with the hash the person expects, compared whole. */
  check: (expectedHash: string | null) => Promise<PluginCheck>;
  /** Installs the folder that passed the check; a fresh plugin is off, an update keeps its switch. */
  install: () => Promise<PluginInstalled>;
  /** Closing the wizard: the core forgets the folder and its check. */
  forget: () => Promise<void>;
  setEnabled: (pluginId: string, enabled: boolean) => Promise<null>;
  /** Its tasks and past runs stay without it; refused while a going run holds it (`InActiveRun`). */
  remove: (pluginId: string) => Promise<null>;
}
