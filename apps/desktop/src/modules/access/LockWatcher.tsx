import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import { Outlet, useLocation, useNavigate } from "react-router";
import { useService, type VaultService } from "../../core/services";
import { useShellStatus } from "../../core/shell-status";

/** Where the person was when the vault locked, kept in memory only: the unlock screen takes it to come back. */
interface ReturnTo {
  remember: (path: string) => void;
  /** The remembered page, once; `/` when there is none. */
  take: () => string;
}

const START = "/";
const NOTHING: ReturnTo = { remember: () => undefined, take: () => START };
const ReturnContext = createContext<ReturnTo>(NOTHING);

export function useReturnTo(): ReturnTo {
  return useContext(ReturnContext);
}

/** At most one `touch_activity` in this time: enough to keep the core's idle timer honest. */
const ACTIVITY_EVERY_MS = 30_000;

/** Forwards the person's input to the core so that auto-lock counts from the last real action. */
function useActivityForward(vault: VaultService | undefined) {
  useEffect(() => {
    if (!vault) return;
    let last = Number.NEGATIVE_INFINITY;
    const forward = () => {
      const now = Date.now();
      if (now - last < ACTIVITY_EVERY_MS) return;
      last = now;
      // A locked vault refuses it, and that is fine: nothing is running down.
      vault.touchActivity().catch(() => undefined);
    };
    const events = ["pointerdown", "keydown"] as const;
    for (const name of events) window.addEventListener(name, forward, true);
    return () => {
      for (const name of events) window.removeEventListener(name, forward, true);
    };
  }, [vault]);
}

/**
 * Follows the vault for the whole window (ADR 0031): a lock leads to the auto-lock screen while runs go on and to
 * the unlock screen otherwise; a wipe leads to the first run. Signing in by the unlock screen takes the person back.
 */
function LockWatcher() {
  const vault = useService("vault");
  const runsActive = useShellStatus().runsActive;
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = useReturnTo();
  const here = useRef(location);
  const busy = useRef(runsActive);
  useEffect(() => {
    here.current = location;
    busy.current = runsActive;
  });
  useActivityForward(vault);

  useEffect(
    () =>
      vault?.onStateChange((state) => {
        if (state === "Uninitialized") navigate("/access/welcome", { replace: true });
        if (state !== "Locked") return;
        const at = here.current;
        if (!at.pathname.startsWith("/access"))
          returnTo.remember(at.pathname + at.search + at.hash);
        navigate(busy.current > 0 ? "/access/autolock" : "/access/unlock", { replace: true });
      }),
    [vault, navigate, returnTo],
  );
  return null;
}

/** The root of the routes: the watcher beside the pages, and the place to keep the page to come back to. */
export function LockLayout() {
  const target = useRef(START);
  const value = useMemo<ReturnTo>(
    () => ({
      remember: (path) => {
        target.current = path;
      },
      take: () => {
        const path = target.current;
        target.current = START;
        return path;
      },
    }),
    [],
  );
  return (
    <ReturnContext.Provider value={value}>
      <LockWatcher />
      <Outlet />
    </ReturnContext.Provider>
  );
}
