import type { Connection, CoreServices } from "../services";
import { parseDevParams, type ScreenSelection } from "./dev-params";
import { createStubVault } from "./stub-vault";

/** The stand-in for the Rust core in the browser (`pnpm dev` and the `stub` build mode). */
export function createStubCore(search: string): CoreServices {
  const dev = parseDevParams(search);
  return {
    dev,
    shell: { runsActive: 2, logErrors: 3, connection: connectionOf(dev) },
    vault: createStubVault(),
  };
}

const CONNECTIONS: readonly string[] = ["ok", "partial", "off"];

/** The reference sets the connection with `net=`; the offline state means no connection. */
function connectionOf(dev: ScreenSelection): Connection {
  const net = dev.extra.net;
  if (net !== undefined && CONNECTIONS.includes(net)) return net as Connection;
  return dev.state === "offline" ? "off" : "ok";
}
