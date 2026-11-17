import { type ReactNode, useEffect, useState } from "react";
import { Navigate } from "react-router";
import type { VaultState } from "../../core/bindings";
import { useService } from "../../core/services";

/** Where each state of the vault belongs: the first run, the unlock screen or the shell. */
export function entryPath(state: VaultState): string {
  if (state === "Uninitialized") return "/access/welcome";
  if (state === "Locked") return "/access/unlock";
  return "/";
}

/** The state of the vault when the screen opens: undefined while the core answers, "none" without a vault. */
export function useVaultState(): VaultState | "none" | undefined {
  const vault = useService("vault");
  const [state, setState] = useState<VaultState>();
  useEffect(() => {
    if (!vault) return;
    let live = true;
    vault.status().then(
      (status) => live && setState(status.state),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [vault]);
  return vault ? state : "none";
}

/**
 * Shows the children only in the allowed states of the vault and otherwise goes where the state belongs. This is
 * navigation, not protection: the core refuses every command the state does not allow. Without a vault service
 * (tests of the shell, a browser build without a core) the children show as they are.
 */
export function VaultGate(props: { allow: readonly VaultState[]; children: ReactNode }) {
  const state = useVaultState();
  if (state === undefined) return null;
  if (state === "none" || props.allow.includes(state)) return props.children;
  return <Navigate to={entryPath(state)} replace />;
}
