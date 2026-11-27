import { useEffect, useState } from "react";

const MINUTE = 60_000;

/** The time now, read again every minute: the time left of a running run counts down while the screen is open. */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(timer);
  }, []);
  return now;
}
