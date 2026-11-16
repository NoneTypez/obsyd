import { useEffect } from "react";
import { RouterProvider } from "react-router";
import { useService } from "../core/services";
import type { AppRouter } from "./router";

export function App(props: { router: AppRouter }) {
  const dev = useService("dev");

  useEffect(() => {
    if (dev) window.__ready = true;
  }, [dev]);

  return <RouterProvider router={props.router} />;
}
