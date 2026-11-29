import { RouterProvider } from "react-router";
import { NoticeLanguage } from "./NoticeLanguage";
import type { AppRouter } from "./router";

/**
 * The application: the router with the shell, and the window's language for the core's notifications. Readiness
 * for the tools comes from `ReadySignal` in the shell.
 */
export function App(props: { router: AppRouter }) {
  return (
    <>
      <NoticeLanguage />
      <RouterProvider router={props.router} />
    </>
  );
}
