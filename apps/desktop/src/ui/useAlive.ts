import { type RefObject, useEffect, useRef } from "react";

/**
 * Whether the component is still mounted, for answers of the core that arrive after it closed. The flag is set in
 * the effect itself, not only cleared in its cleanup: StrictMode (the dev window) runs it as mount, cleanup, mount,
 * and a flag cleared once stayed cleared and dropped every answer (Q84).
 */
export function useAlive(): RefObject<boolean> {
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  return alive;
}
