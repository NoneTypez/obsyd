import { type CoreInfo, commands } from "../bindings";

export type { CoreInfo };

/** Asks the Rust core who it is. The test command of T00b; the types are generated, not written. */
export function getCoreInfo(): Promise<CoreInfo> {
  return commands.coreInfo();
}

/**
 * Developer handle for checking the bridge by hand in the window (Web Inspector):
 * `await window.__obsyd.coreInfo()`. Installed only inside Tauri; a plain browser has no core to ask.
 */
export function installDevHandle(target: Window): void {
  if (!("__TAURI_INTERNALS__" in target)) return;
  target.__obsyd = { coreInfo: getCoreInfo };
}
