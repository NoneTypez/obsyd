import { useCallback, useMemo, useRef, useState } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import type { WalletRow } from "../../core/wallets-service";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { PageActions } from "../../ui/PageHead";
import { useReadyHold } from "../../ui/ReadySignal";
import { type PanelTab, WalletPanel } from "./panel/WalletPanel";
import { useWallets } from "./use-wallets";
import styles from "./Wallets.module.css";
import { WalletsBody } from "./WalletsBody";
import { WalletsToolbar } from "./WalletsToolbar";
import { filterWallets, type Owner } from "./wallets-view";

/** Import (W04) and generation (W03) in the head of the page, as the reference shows them (Q54). */
function HeadActions() {
  const { t } = useT();
  return (
    <PageActions>
      <Button icon="download">{t("wl.action.import")}</Button>
      <Button kind="primary" icon="plus">
        {t("wl.action.generate")}
      </Button>
    </PageActions>
  );
}

/**
 * The wallets screen (WL-01, W01): every wallet of the vault with its value and the time of its data, the owner
 * filter, search and «Refresh balances». While the sources are silent the shell shows the offline banner above.
 */
export function WalletsPage() {
  const service = useService("wallets");
  const dev = useService("dev");
  const preset = dev?.wallets;
  const { load, busy, retry, refresh, reload } = useWallets(service);
  const [owner, setOwner] = useState<Owner>(preset?.owner ?? "all");
  const [query, setQuery] = useState("");
  // The open panel: a wallet id and the tab it opens at (the reference state may open one).
  const [panel, setPanel] = useState<{ walletId: string; tab: PanelTab; still?: boolean } | null>(
    preset?.panel ? { ...preset.panel, still: true } : null,
  );
  const opener = useRef<HTMLElement | null>(null);
  const openPanel = useCallback((row: WalletRow, from: HTMLElement) => {
    opener.current = from;
    setPanel({ walletId: row.id, tab: "tokens" });
  }, []);
  const panelRow =
    panel && load.kind === "ready" ? load.rows.find((row) => row.id === panel.walletId) : undefined;
  const rows = useMemo(
    () => (load.kind === "ready" ? filterWallets(load.rows, { owner, query }) : []),
    [load, owner, query],
  );
  // The tools wait for the list; the reference loading state never gets one, so it is shown as it is.
  useReadyHold(load.kind === "loading" && service !== undefined && dev?.state !== "loading");

  return (
    <>
      <HeadActions />
      <section className={cls(styles.main)}>
        <WalletsToolbar
          query={query}
          onQuery={setQuery}
          owner={owner}
          onOwner={setOwner}
          busy={busy}
          onRefresh={() => void refresh()}
        />
        <WalletsBody
          load={load}
          rows={rows}
          onRetry={retry}
          onOpen={openPanel}
          selected={preset?.selected}
          sort={preset?.sort}
        />
      </section>
      {panel && panelRow ? (
        <WalletPanel
          row={panelRow}
          service={service}
          tab={panel.tab}
          still={panel.still === true}
          onClose={() => setPanel(null)}
          returnFocus={() => opener.current}
          onRefreshed={reload}
        />
      ) : null}
    </>
  );
}
