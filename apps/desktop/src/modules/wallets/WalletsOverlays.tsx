import { useCallback, useRef, useState } from "react";
import type { TokensPreset } from "../../core/stub/stub-wallet-tokens";
import type { WalletsPreset } from "../../core/stub/stub-wallets";
import type { WalletRow, WalletsService } from "../../core/wallets-service";
import { AddEvmDialog } from "../../ui/evm/AddEvmDialog";
import type { EvmStart } from "../../ui/evm/evm-form";
import { GenerateDialog } from "./generate/GenerateDialog";
import type { GenerateStart } from "./generate/generate-state";
import { ImportDialog } from "./import/ImportDialog";
import type { ImportStart } from "./import/import-state";
import { type PanelTab, WalletPanel } from "./panel/WalletPanel";
import { SendDialog } from "./send/SendDialog";
import type { SendStart } from "./send/send-state";
import type { WalletsLoad } from "./use-wallets";
import { WalletsExport, type WalletsExporting } from "./WalletsExport";

type Panel = { walletId: string; tab: PanelTab; still?: boolean; tokens?: TokensPreset };
type Generating = { start?: GenerateStart | undefined };
type Importing = { start?: ImportStart | undefined };
type AddingEvm = { start?: EvmStart | undefined };
type Sending = { walletId: string; start?: SendStart | undefined; opener?: HTMLElement };

/**
 * What opens over the wallets screen: the panel of a wallet (W02), the generation dialog (W03), the import
 * dialog (W04), «Add EVM network» (W06), the CSV export (W08) and «Send» (W07). A reference state may open any of them at a given place.
 */
export function useWalletsOverlays(
  preset:
    | Pick<WalletsPreset, "panel" | "generate" | "import" | "evm" | "export" | "send">
    | undefined,
) {
  const [panel, setPanel] = useState<Panel | null>(
    preset?.panel ? { ...preset.panel, still: true } : null,
  );
  const [generating, setGenerating] = useState<Generating | null>(
    preset?.generate ? { start: preset.generate } : null,
  );
  const [importing, setImporting] = useState<Importing | null>(
    preset?.import ? { start: preset.import } : null,
  );
  const [addingEvm, setAddingEvm] = useState<AddingEvm | null>(
    preset?.evm ? { start: preset.evm } : null,
  );
  const [exporting, setExporting] = useState<WalletsExporting | null>(
    preset?.export ? { preset: preset.export, ids: preset.export.scope?.ids ?? [] } : null,
  );
  const [sending, setSending] = useState<Sending | null>(preset?.send ?? null);
  const opener = useRef<HTMLElement | null>(null);
  const openPanel = useCallback((row: WalletRow, from: HTMLElement) => {
    opener.current = from;
    setPanel({ walletId: row.id, tab: "tokens" });
  }, []);
  const openGenerate = useCallback(() => setGenerating({}), []);
  const openImport = useCallback(() => setImporting({}), []);
  const openEvm = useCallback(() => setAddingEvm({}), []);
  const openExport = useCallback((ids: readonly string[]) => setExporting({ ids }), []);
  const openSend = useCallback(
    (walletId: string, opener: HTMLElement) => setSending({ walletId, opener }),
    [],
  );
  return {
    ...{ panel, setPanel, opener, openPanel, generating, setGenerating, openGenerate },
    ...{ importing, setImporting, openImport, addingEvm, setAddingEvm, openEvm },
    ...{ exporting, setExporting, openExport, sending, setSending, openSend },
  };
}

export function WalletsOverlays(props: {
  overlays: ReturnType<typeof useWalletsOverlays>;
  load: WalletsLoad;
  service: WalletsService | undefined;
  reload: () => void;
  /** «Show key» of the panel (W05). */
  onKey?: ((walletId: string) => void) | undefined;
}) {
  const { panel, setPanel, opener, generating, setGenerating, importing, setImporting } =
    props.overlays;
  const { addingEvm, setAddingEvm, exporting, setExporting, sending, setSending } = props.overlays;
  const rows = props.load.kind === "ready" ? props.load.rows : [];
  const from = sending ? rows.find((wallet) => wallet.id === sending.walletId) : undefined;
  const row = panel ? rows.find((wallet) => wallet.id === panel.walletId) : undefined;
  return (
    <>
      {panel && row ? (
        <WalletPanel
          row={row}
          service={props.service}
          tab={panel.tab}
          still={panel.still === true}
          tokens={panel.tokens}
          onClose={() => setPanel(null)}
          onRefreshed={props.reload}
          returnFocus={() => opener.current}
          onKey={props.onKey}
          onSend={props.overlays.openSend}
        />
      ) : null}
      {generating ? (
        <GenerateDialog
          service={props.service}
          start={generating.start}
          onClose={() => setGenerating(null)}
          onGenerated={props.reload}
        />
      ) : null}
      {importing ? (
        <ImportDialog
          service={props.service}
          start={importing.start}
          onClose={() => setImporting(null)}
          onImported={props.reload}
        />
      ) : null}
      {addingEvm ? (
        <AddEvmDialog start={addingEvm.start} onClose={() => setAddingEvm(null)} />
      ) : null}
      {sending && from ? (
        <SendDialog
          row={from}
          start={sending.start}
          onClose={() => setSending(null)}
          onSent={props.reload}
          returnFocus={() => sending.opener}
        />
      ) : null}
      {exporting ? (
        <WalletsExport exporting={exporting} onClose={() => setExporting(null)} />
      ) : null}
    </>
  );
}
