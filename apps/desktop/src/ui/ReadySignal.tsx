import { useEffect } from "react";
import { useService } from "../core/services";

// The components that are still loading what the page shows (see `useReadyHold`), and the signals waiting on them.
let holds = 0;
const waiting = new Set<() => void>();

/**
 * Keeps `window.__ready` off while `active`: a part of the page that loads its data after the first frame (the
 * export dialog, C08) holds the signal until its content is on the screen.
 */
export function useReadyHold(active: boolean) {
  useEffect(() => {
    if (!active) return;
    holds += 1;
    return () => {
      holds -= 1;
      for (const retry of waiting) retry();
    };
  }, [active]);
}

/**
 * Tells the tools (screenshots, e2e) that the page is on the screen: `window.__ready` one frame after React
 * has committed the frame together with the page of the route and nothing holds it (`useReadyHold`). It is
 * rendered inside the shell and inside the card of an access screen (A01), so the page is already in the DOM when
 * its effect runs (Q30: readiness taken from the router state came before the page). Only with the stub core.
 */
export function ReadySignal() {
  const dev = useService("dev");
  useEffect(() => {
    if (!dev) return;
    let frame = 0;
    const retry = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (holds === 0) window.__ready = true;
      });
    };
    waiting.add(retry);
    retry();
    return () => {
      waiting.delete(retry);
      cancelAnimationFrame(frame);
    };
  }, [dev]);
  return null;
}
