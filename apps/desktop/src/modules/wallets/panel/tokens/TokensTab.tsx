import { useState } from "react";
import type { TokensPreset } from "../../../../core/stub/stub-wallet-tokens";
import type { WalletPanel, WalletsService } from "../../../../core/wallets-service";
import { TokensTable } from "../TokensTable";
import { AddTokenDialog } from "./AddTokenDialog";
import { HiddenTokensDialog } from "./HiddenTokensDialog";
import { TokenMenu } from "./TokenMenu";
import { TokensFooter } from "./TokensFooter";

type Open = "hidden" | "add" | null;

/**
 * The tokens tab with the found tokens of W11 (ADR 0103): the «⋯» of a found row, the hidden list and «Add token
 * by contract» (an EVM wallet only). A state of the stub core opens any of them.
 */
export function TokensTab(props: {
  panel: WalletPanel;
  walletId: string;
  evm: boolean;
  service: WalletsService | undefined;
  start: TokensPreset | undefined;
  onChoose: (network: string, token: string, hidden: boolean | null) => void;
  onAdded: () => void;
}) {
  const { start, service, panel } = props;
  const [open, setOpen] = useState<Open>(start?.open === "menu" ? null : (start?.open ?? null));
  const menuOpen = start?.open === "menu";
  const still = start !== undefined;
  const firstFound = panel.tokens.find((row) => row.found)?.found?.token;
  return (
    <>
      <TokensTable
        tokens={panel.tokens}
        menu={(row) => (
          <TokenMenu
            row={row}
            open={menuOpen && row.found?.token === firstFound}
            onChoose={props.onChoose}
          />
        )}
      />
      <TokensFooter
        hidden={panel.hidden.length}
        onHidden={() => setOpen("hidden")}
        onAdd={props.evm && service ? () => setOpen("add") : undefined}
      />
      {open === "hidden" && panel.hidden.length > 0 ? (
        <HiddenTokensDialog
          hidden={panel.hidden}
          still={still}
          onShow={(token) => props.onChoose(token.network, token.token, false)}
          onClose={() => setOpen(null)}
        />
      ) : null}
      {open === "add" && service ? (
        <AddTokenDialog
          service={service}
          walletId={props.walletId}
          start={start?.open === "add" ? start.add : undefined}
          onAdded={props.onAdded}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}
