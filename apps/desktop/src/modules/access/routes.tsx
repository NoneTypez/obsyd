import type { ReactNode } from "react";
import { Navigate, Outlet, type RouteObject } from "react-router";
import type { VaultState } from "../../core/bindings";
import { cls } from "../../ui/cls";
import styles from "./Access.module.css";
import { AccessFlowProvider } from "./AccessFlow";
import { AutoLock } from "./AutoLock";
import { CreatePassword } from "./CreatePassword";
import { Forgot } from "./Forgot";
import { NewPassword } from "./NewPassword";
import { RecoveryKey } from "./RecoveryKey";
import { RestoreBackup } from "./RestoreBackup";
import { Unlock } from "./Unlock";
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
const LOCKED = ["Locked"] as const;

/**
 * A gate per screen. The key matters: the routes put their gates at the same place of the tree, and without it
 * React keeps one gate (and the vault state it fetched earlier) across screens.
 */
function gated(name: string, allow: readonly VaultState[], screen: ReactNode) {
  return (
    <VaultGate key={name} allow={allow}>
      {screen}
    </VaultGate>
  );
}

/** `/access/*`: the first run (A01), the unlock and auto-lock screens and signing in with the recovery key (A02) and restoring a backup (A03). */
export function accessRoute(): RouteObject {
  return {
    path: "/access",
    element: <AccessLayout />,
    children: [
      { path: "welcome", element: gated("welcome", FIRST_RUN, <Welcome />) },
      {
        path: "create-password",
        element: gated("create-password", FIRST_RUN, <CreatePassword />),
      },
      { path: "recovery-key", element: <RecoveryKey /> },
      { path: "unlock", element: gated("unlock", LOCKED, <Unlock />) },
      { path: "autolock", element: gated("autolock", LOCKED, <AutoLock />) },
      { path: "forgot", element: gated("forgot", LOCKED, <Forgot />) },
      {
        path: "new-password",
        element: gated("new-password", LOCKED, <NewPassword />),
      },
      { path: "new-key", element: <RecoveryKey kind="replaced" /> },
      { path: "restore-backup", element: gated("restore-backup", FIRST_RUN, <RestoreBackup />) },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  };
}

/** The reference screens of the access module that the stub core can open directly. */
export const ACCESS_SCREENS = [
  "welcome",
  "create-password",
  "recovery-key",
  "unlock",
  "autolock",
  "forgot",
  "new-password",
  "new-key",
  "restore-backup",
] as const;
