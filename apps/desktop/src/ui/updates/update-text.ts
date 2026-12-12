import type { UpdateError, UpdateStatus } from "../../core/updates-service";

const REFUSALS: Record<UpdateError, string> = {
  RunsActive: "upd.err.runs",
  Busy: "upd.err.busy",
  BadSignature: "upd.err.signature",
  Offline: "upd.err.offline",
  NoUpdate: "upd.err.failed",
  Failed: "upd.err.failed",
};

/** The catalog sentence of a refused or failed installation; anything not an `UpdateError` reads as a failure. */
export function refusalKey(error: unknown): string {
  return typeof error === "string" && error in REFUSALS
    ? REFUSALS[error as UpdateError]
    : "upd.err.failed";
}

/** The line under the version when no newer one is offered. */
export function stateKey(status: UpdateStatus): string {
  if (status.failed) return "st.gen.ver.failed";
  return status.checked ? "st.gen.ver.latest" : "st.gen.ver.unchecked";
}
