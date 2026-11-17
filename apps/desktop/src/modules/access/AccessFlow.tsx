import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { useService } from "../../core/services";

/**
 * The access flows between their screens: the recovery key the core just issued (first run, ADR 0030; after signing
 * in with a key, ADR 0031) and the key the person typed to sign in. Both live only in this state while their screens
 * are on the display: never in storage, the address, a log or a store of the application. A lock wipes them.
 */
interface AccessFlow {
  recoveryKey: string | undefined;
  issue: (key: string) => void;
  finish: () => void;
  /** The key typed on the "forgot" screen, held until it signs in (the core checks it with the new password). */
  typedKey: string;
  setTypedKey: (key: string) => void;
  /** The core refused the typed key: the "forgot" screen shows the one error. */
  keyRefused: boolean;
  refuseKey: () => void;
}

const FlowContext = createContext<AccessFlow | undefined>(undefined);

export function AccessFlowProvider(props: { children: ReactNode }) {
  // The stub core fills the reference screens with their fictional demo keys.
  const preset = useService("dev")?.access;
  const vault = useService("vault");
  const [recoveryKey, setRecoveryKey] = useState(preset?.recoveryKey);
  const [typedKey, setTypedKeyValue] = useState(preset?.typedKey ?? "");
  const [keyRefused, setKeyRefused] = useState(preset?.keyError ?? false);

  useEffect(
    () =>
      vault?.onStateChange((state) => {
        if (state !== "Locked") return;
        setRecoveryKey(undefined);
        setTypedKeyValue("");
      }),
    [vault],
  );

  const flow = useMemo<AccessFlow>(
    () => ({
      recoveryKey,
      issue: (key) => {
        setRecoveryKey(key);
        setTypedKeyValue("");
      },
      finish: () => setRecoveryKey(undefined),
      typedKey,
      setTypedKey: (key) => {
        setTypedKeyValue(key);
        setKeyRefused(false);
      },
      keyRefused,
      refuseKey: () => setKeyRefused(true),
    }),
    [recoveryKey, typedKey, keyRefused],
  );
  return <FlowContext.Provider value={flow}>{props.children}</FlowContext.Provider>;
}

export function useAccessFlow(): AccessFlow {
  const flow = useContext(FlowContext);
  if (!flow) throw new Error("useAccessFlow is used outside AccessFlowProvider");
  return flow;
}
