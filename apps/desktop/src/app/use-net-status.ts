import { useEffect, useState } from "react";
import type { NetStatus } from "../core/net-service";
import { useService } from "../core/services";
import { useReadyHold } from "../ui/ReadySignal";

/**
 * The state of the data sources, kept current by the core's changes; `undefined` until the first answer or
 * without a net service. The ready signal waits for the first answer, so that a screenshot shows it.
 */
export function useNetStatus(): NetStatus | undefined {
  const net = useService("net");
  const [status, setStatus] = useState<NetStatus>();
  useEffect(() => {
    if (!net) return;
    let live = true;
    let told = false;
    const stop = net.onChange((next) => {
      told = true;
      if (live) setStatus(next);
    });
    void net.status().then((first) => {
      // A change told meanwhile is newer than this answer.
      if (live && !told) setStatus(first);
    });
    return () => {
      live = false;
      stop();
    };
  }, [net]);
  useReadyHold(net !== undefined && status === undefined);
  return status;
}
