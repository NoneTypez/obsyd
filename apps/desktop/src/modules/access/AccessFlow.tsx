import { createContext, type ReactNode, useContext, useMemo, useState } from "react";
import { useService } from "../../core/services";

/**
 * The first run between its screens: the recovery key the core just issued. It lives only in this state while the
 * key step is on the screen (ADR 0030): never in storage, the address, a log or a store of the application.
 */
interface AccessFlow {
  recoveryKey: string | undefined;
  issue: (key: string) => void;
  finish: () => void;
}

const FlowContext = createContext<AccessFlow | undefined>(undefined);

export function AccessFlowProvider(props: { children: ReactNode }) {
  // The stub core fills the reference `recovery-key` screen with its fictional demo key.
  const preset = useService("dev")?.access?.recoveryKey;
  const [recoveryKey, setRecoveryKey] = useState(preset);
  const flow = useMemo<AccessFlow>(
    () => ({
      recoveryKey,
      issue: setRecoveryKey,
      finish: () => setRecoveryKey(undefined),
    }),
    [recoveryKey],
  );
  return <FlowContext.Provider value={flow}>{props.children}</FlowContext.Provider>;
}

export function useAccessFlow(): AccessFlow {
  const flow = useContext(FlowContext);
  if (!flow) throw new Error("useAccessFlow is used outside AccessFlowProvider");
  return flow;
}
