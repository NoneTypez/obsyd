import { useEffect, useState } from "react";
import type { ProfileDeletion, ProfilesService } from "../../../core/profiles-service";
import { useAlive } from "../../../ui/useAlive";

/** What the core says the deletion takes; `null` while it is asked. */
export function useDeletion(service: ProfilesService | undefined, ids: string[]) {
  const alive = useAlive();
  const [summary, setSummary] = useState<ProfileDeletion | null>(null);
  const key = ids.join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the ids
  useEffect(() => {
    void service?.deletion(ids).then(
      (counts) => alive.current && setSummary(counts),
      () => undefined,
    );
  }, [service, key, alive]);
  return summary;
}
