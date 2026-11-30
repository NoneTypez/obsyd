import { useEffect, useState } from "react";
import { useService } from "../../core/services";
import { useReadyHold } from "../../ui/ReadySignal";
import { useAlive } from "../../ui/useAlive";

/** The version of the build, asked once from the core; `null` while asked or when the core does not answer. */
export function useVersion(): string | null {
  const settings = useService("settings");
  const alive = useAlive();
  const [version, setVersion] = useState<string | null | undefined>(settings ? undefined : null);
  useReadyHold(version === undefined);
  useEffect(() => {
    if (!settings) return;
    settings.about().then(
      (info) => alive.current && setVersion(info.version),
      () => alive.current && setVersion(null),
    );
  }, [settings]);
  return version ?? null;
}
