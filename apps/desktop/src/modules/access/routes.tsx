import { Navigate, Outlet, type RouteObject } from "react-router";
import { cls } from "../../ui/cls";
import styles from "./Access.module.css";
import { AccessFlowProvider } from "./AccessFlow";
import { CreatePassword } from "./CreatePassword";
import { RecoveryKey } from "./RecoveryKey";
import { UnlockPlaceholder } from "./UnlockPlaceholder";
import { VaultGate } from "./vault-state";
import { Welcome } from "./Welcome";

/** The access screens live outside the shell: their own frame, their own readiness signal (in the card). */
function AccessLayout() {
  return (
    <main className={cls(styles.auth)}>
      <AccessFlowProvider>
        <Outlet />
      </AccessFlowProvider>
    </main>
  );
}

const FIRST_RUN = ["Uninitialized"] as const;

/** `/access/*`: the first run (A01) and, for now, a stand-in for the unlock screen (A02). */
export function accessRoute(): RouteObject {
  return {
    path: "/access",
    element: <AccessLayout />,
    children: [
      { path: "welcome", element: <VaultGate allow={FIRST_RUN}>{<Welcome />}</VaultGate> },
      {
        path: "create-password",
        element: <VaultGate allow={FIRST_RUN}>{<CreatePassword />}</VaultGate>,
      },
      { path: "recovery-key", element: <RecoveryKey /> },
      {
        path: "unlock",
        element: <VaultGate allow={["Locked"]}>{<UnlockPlaceholder />}</VaultGate>,
      },
      // Restoring from a backup arrives with task A03.
      { path: "restore-backup", element: <Navigate to="/access/welcome" replace /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  };
}

/** The reference screens of the access module that the stub core can open directly. */
export const ACCESS_SCREENS = ["welcome", "create-password", "recovery-key", "unlock"] as const;
