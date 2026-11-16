import { useEffect, useSyncExternalStore } from "react";
import { RouterProvider } from "react-router";
import { useService } from "../core/services";
import type { AppRouter } from "./router";

export function App(props: { router: AppRouter }) {
  const dev = useService("dev");
  // A lazy page (the stub core's dev pages) is not on the screen until the router has initialized.
  const initialized = useSyncExternalStore(
    (notify) => props.router.subscribe(notify),
    () => props.router.state.initialized,
  );

  // One frame later, so that the page the router has just loaded is painted when the tools look.
  useEffect(() => {
    if (!dev || !initialized) return;
    const frame = requestAnimationFrame(() => {
      window.__ready = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [dev, initialized]);

  return <RouterProvider router={props.router} />;
}
