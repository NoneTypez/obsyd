import type { WalletsService } from "../../../core/wallets-service";
import { type RevealStart, useSecretReveal } from "../../../ui/useSecretReveal";

/** A reference state: the password of the stub and the seconds left the still shot shows. */
export type KeyStart = RevealStart;

/**
 * «Show key» (W05, ADR 0046) over the shared reveal (`ui/useSecretReveal`): the key lives in the dialog state only
 * and is dropped after its time, on the core's `RevealExpired` (a lock too) or when the dialog closes.
 */
export function useKeyReveal(props: {
  service: WalletsService | undefined;
  walletId: string;
  start?: KeyStart | undefined;
  onHidden: () => void;
}) {
  const { service, walletId } = props;
  return useSecretReveal({
    reveal: service && ((password) => service.revealKey(walletId, password)),
    onExpired: service?.onRevealExpired,
    start: props.start,
    onHidden: props.onHidden,
  });
}
