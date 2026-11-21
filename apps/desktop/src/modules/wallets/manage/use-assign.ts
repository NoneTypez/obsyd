import { useEffect, useState } from "react";
import type { ProfileRow, ProfilesService } from "../../../core/profiles-service";
import type { WalletRow, WalletsService } from "../../../core/wallets-service";
import { conflictOf } from "./assign-text";

/** The value of the «Pool» option of the profile menu; profile ids are UUIDs, so it never meets one. */
export const POOL = "pool";

type Status = { kind: "idle" } | { kind: "busy" } | { kind: "failed" } | { kind: "taken" };

/** The profiles to choose from (in the order of the profiles screen); `null` while they load. */
function useProfiles(service: ProfilesService | undefined) {
  const [profiles, setProfiles] = useState<ProfileRow[] | null>(service ? null : []);
  useEffect(() => {
    let live = true;
    service?.list().then(
      (rows) => live && setProfiles(rows),
      () => live && setProfiles([]),
    );
    return () => {
      live = false;
    };
  }, [service]);
  return profiles;
}

/**
 * The assign dialog: the chosen profile (the first one, or the pool when there is none) and the request to the
 * core. When the core refuses with `ProfileChainTaken` the dialog names the profile and the network and keeps
 * «Assign» off until another choice (the reference `assign-error`).
 */
export function useAssign(props: {
  wallets: WalletsService | undefined;
  profilesService: ProfilesService | undefined;
  rows: readonly WalletRow[];
  walletIds: string[];
  /** A reference state opens on the core's refusal. */
  refused?: boolean | undefined;
  onDone: () => void;
}) {
  const profiles = useProfiles(props.profilesService);
  const [picked, setPicked] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: props.refused ? "taken" : "idle" });
  const choice = picked ?? profiles?.[0]?.id ?? POOL;
  const profileId = choice === POOL ? null : choice;
  const profile = profiles?.find((row) => row.id === profileId);
  // The core judges the rule; the list only tells which network to name (the first chosen one if it cannot).
  const firstChain = props.rows.find((row) => props.walletIds.includes(row.id))?.chain ?? null;
  const named = conflictOf(props.rows, props.walletIds, profileId) ?? firstChain;
  const conflict = status.kind === "taken" ? named : null;
  const choose = (value: string) => {
    setPicked(value);
    setStatus({ kind: "idle" });
  };
  const assign = async () => {
    if (!props.wallets || conflict) return;
    setStatus({ kind: "busy" });
    try {
      await props.wallets.assign(props.walletIds, profileId);
      props.onDone();
    } catch (error) {
      setStatus({ kind: error === "ProfileChainTaken" ? "taken" : "failed" });
    }
  };
  return { profiles, choice, profile, conflict, status, choose, assign };
}
