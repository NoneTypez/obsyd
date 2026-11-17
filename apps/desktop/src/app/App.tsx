import { RouterProvider } from "react-router";
import type { AppRouter } from "./router";

/** The application: the router with the shell. Readiness for the tools comes from `ReadySignal` in the shell. */
export function App(props: { router: AppRouter }) {
  return <RouterProvider router={props.router} />;
}
