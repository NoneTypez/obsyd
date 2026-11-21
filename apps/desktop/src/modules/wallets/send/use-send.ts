import { useCallback, useEffect, useRef, useState } from "react";
import type { TransferService } from "../../../core/transfer-service";
import type { WalletsService } from "../../../core/wallets-service";
import {
  type QuoteState,
  requestOf,
  type SendAsset,
  type SendFields,
  type SendPhase,
  type SendStart,
  sendAssets,
} from "./send-state";

/** How long typing must pause before the core is asked for the fee (each quote asks the node). */
export const QUOTE_DELAY_MS = 400;

const EMPTY: SendFields = { to: "", asset: "", amount: "" };

/** The held assets of the wallet (its panel), the first chosen; a reference state brings its own. */
function useAssets(wallets: WalletsService | undefined, walletId: string, start?: SendStart) {
  const [assets, setAssets] = useState<SendAsset[] | null>(start?.assets ?? null);
  useEffect(() => {
    if (start?.assets || !wallets) return;
    let live = true;
    wallets.panel(walletId).then(
      (panel) => live && setAssets(sendAssets(panel.tokens)),
      () => live && setAssets([]),
    );
    return () => {
      live = false;
    };
  }, [wallets, walletId, start]);
  return assets;
}

/** The fee of the request as typed, asked again after each pause in typing; none while the form is incomplete. */
function useQuote(
  service: TransferService,
  request: ReturnType<typeof requestOf>,
  edited: boolean,
  start?: SendStart,
) {
  const [quote, setQuote] = useState<QuoteState>(start?.quote ?? { kind: "none" });
  const key = request ? JSON.stringify(request) : "";
  useEffect(() => {
    // A reference state keeps its figures until the first edit.
    if (!edited) return;
    const asked = key ? (JSON.parse(key) as NonNullable<typeof request>) : null;
    if (!asked) {
      setQuote({ kind: "none" });
      return;
    }
    setQuote({ kind: "loading" });
    let live = true;
    const timer = setTimeout(() => {
      service.quote(asked).then(
        (ready) => live && setQuote({ kind: "ready", quote: ready }),
        (error: unknown) => live && setQuote({ kind: "failed", error }),
      );
    }, QUOTE_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [service, key, edited]);
  return quote;
}

/**
 * «Send» (WL-09, W07): the fields, the fee the core quotes, «Sign and send» and its result. Editing drops a
 * refusal; nothing is sent while the form is incomplete or the fee unknown.
 */
export function useSend(
  service: TransferService,
  wallets: WalletsService | undefined,
  walletId: string,
  start?: SendStart,
) {
  const assets = useAssets(wallets, walletId, start);
  const [typed, setTyped] = useState<SendFields>(start?.fields ?? EMPTY);
  const [phase, setPhase] = useState<SendPhase>(start?.phase ?? { kind: "form" });
  const [edited, setEdited] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const fields = typed.asset || !assets?.[0] ? typed : { ...typed, asset: assets[0].value };
  const request = requestOf(walletId, assets ?? [], fields);
  const quote = useQuote(service, request, edited, start);
  const signing = phase.kind === "signing";
  const edit = useCallback((name: keyof SendFields, value: string) => {
    setTyped((old) => ({ ...old, [name]: value }));
    setEdited(true);
    setPhase({ kind: "form" });
  }, []);
  const submit = () => {
    if (!request || quote.kind !== "ready" || signing) return;
    const asset = request.asset;
    setPhase({ kind: "signing" });
    service.send(request).then(
      (sent) =>
        alive.current && setPhase({ kind: "sent", hash: sent.hash, amount: request.amount, asset }),
      (error: unknown) => alive.current && setPhase({ kind: "refused", error }),
    );
  };
  const ready = request !== null && quote.kind === "ready" && !signing;
  return { assets, fields, phase, quote, edit, submit, signing, ready };
}
