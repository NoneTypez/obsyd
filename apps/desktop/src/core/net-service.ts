import type { Connection, NetStatus_Serialize, SourceStatus_Serialize } from "./bindings";

export type { Connection };
/** The state of the data sources as the core sends it (X02, ADR 0037): names and times, no address. */
export type NetStatus = NetStatus_Serialize;
export type SourceStatus = SourceStatus_Serialize;

/**
 * The data sources behind the connection indicator (SH-03, SH-04) and the offline banner (SH-05). Times are
 * ISO 8601; the core sends UTC and the window shows them in the system time zone.
 */
export interface NetService {
  status: () => Promise<NetStatus>;
  /** Tells every change of the state; returns the way to stop listening. */
  onChange: (listener: (status: NetStatus) => void) => () => void;
  /** «Retry»: asks every source again; the answer comes through `onChange`. */
  check: () => Promise<null>;
}
