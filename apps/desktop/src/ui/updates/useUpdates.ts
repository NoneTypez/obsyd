import { useCallback, useEffect, useState } from "react";
import { useService } from "../../core/services";
import type { UpdateStatus } from "../../core/updates-service";
import { useReadyHold } from "../ReadySignal";
import { useAlive } from "../useAlive";
import { refusalKey } from "./update-text";

export interface Updates {
  /** `undefined` while the first answer comes or without an updates service. */
  status: UpdateStatus | undefined;
  /** The download in whole percents, `null` before the first step. */
  percent: number | null;
  /** The catalog key of the last refused installation, `null` when none. */
  refusal: string | null;
  checking: boolean;
  check: () => void;
  install: () => void;
}

/** The updates of the core (U01): the status kept current by its changes, «Check for updates» and «Update». */
export function useUpdates(): Updates {
  const updates = useService("updates");
  const alive = useAlive();
  const [status, setStatus] = useState<UpdateStatus>();
  const [percent, setPercent] = useState<number | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  useReadyHold(updates !== undefined && status === undefined);
  useEffect(() => {
    if (!updates) return;
    let told = false;
    const stopStatus = updates.onStatus((next) => {
      told = true;
      if (alive.current) setStatus(next);
    });
    const stopProgress = updates.onProgress((next) => alive.current && setPercent(next));
    void updates.status().then((first) => alive.current && !told && setStatus(first));
    return () => {
      stopStatus();
      stopProgress();
    };
  }, [updates]);
  const check = useCallback(() => {
    if (!updates) return;
    setChecking(true);
    updates
      .check()
      .then(
        (next) => alive.current && setStatus(next),
        () => undefined,
      )
      .finally(() => alive.current && setChecking(false));
  }, [updates]);
  const install = useCallback(() => {
    if (!updates) return;
    setRefusal(null);
    setPercent(null);
    // A success restarts the application: only a refusal or a failure comes back.
    updates.install().catch((error: unknown) => alive.current && setRefusal(refusalKey(error)));
  }, [updates]);
  return { status, percent, refusal, checking, check, install };
}
