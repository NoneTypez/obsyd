import { useEffect } from "react";
import { useService } from "../core/services";

/**
 * Tells the tools (screenshots, e2e) that the page is on the screen: `window.__ready` one frame after React
 * has committed the frame together with the page of the route. It is rendered inside the shell and inside the card
 * of an access screen (A01), so the page is already in the DOM when its effect runs (Q30: readiness taken from the
 * router state came before the page). Only with the stub core.
 */
export function ReadySignal() {
  const dev = useService("dev");
  useEffect(() => {
    if (!dev) return;
    const frame = requestAnimationFrame(() => {
      window.__ready = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [dev]);
  return null;
}
