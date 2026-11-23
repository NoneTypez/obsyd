import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { PageActions } from "../../ui/PageHead";
import { useReadyHold } from "../../ui/ReadySignal";
import { ManageOverlays } from "./manage/ManageOverlays";
import { WalletTransfer } from "./menu/WalletTransfer";
import { useWalletsScreen } from "./use-wallets-screen";
import styles from "./Wallets.module.css";
import { WalletsBody } from "./WalletsBody";
import { WalletsOverlays } from "./WalletsOverlays";
import { WalletsToolbar } from "./WalletsToolbar";

/** Import (W04) and generation (W03) in the head of the page. */
function HeadActions(props: { onGenerate: () => void; onImport: () => void }) {
  const { t } = useT();
  return (
    <PageActions>
      <Button icon="download" onClick={props.onImport}>
        {t("wl.action.import")}
      </Button>
      <Button kind="primary" icon="plus" onClick={props.onGenerate}>
        {t("wl.action.generate")}
      </Button>
    </PageActions>
  );
}

/**
 * The wallets screen (WL-01, W01): every wallet of the vault with its value and the time of its data, the network
 * and owner filters, search and «Refresh balances»; the row menu and the selection bar assign, delete and show a
 * key (W05), send (W07) and open a transfer with an exchange (W09). While the sources are silent the shell shows
 * the offline banner above.
 */
export function WalletsPage() {
  const screen = useWalletsScreen();
  const { service, dev, preset, list, overlays, filters } = screen;
  // The tools wait for the list; the reference loading state never gets one, so it is shown as it is.
  useReadyHold(list.load.kind === "loading" && service !== undefined && dev?.state !== "loading");
  return (
    <>
      <HeadActions onGenerate={overlays.openGenerate} onImport={overlays.openImport} />
      <section className={cls(styles.main)}>
        <WalletsToolbar
          query={filters.query}
          onQuery={filters.setQuery}
          owner={filters.owner}
          onOwner={filters.setOwner}
          busy={list.busy}
          onRefresh={() => void list.refresh()}
          onEvm={overlays.openEvm}
          onExport={() => overlays.openExport([...screen.selection.getState().ids])}
          rows={screen.all}
          network={filters.network}
          onNetwork={filters.setNetwork}
          netMenu={preset?.netMenu === true}
        />
        <WalletsBody
          load={list.load}
          rows={screen.rows}
          onRetry={list.retry}
          selection={screen.selection}
          actions={screen.actions}
          onGenerate={overlays.openGenerate}
          onImport={overlays.openImport}
          sort={preset?.sort}
          menu={preset?.menu}
        />
      </section>
      <WalletsOverlays
        overlays={overlays}
        load={list.load}
        service={service}
        reload={list.reload}
        onKey={screen.manage.showKey}
      />
      <ManageOverlays
        manage={screen.manage}
        rows={screen.all}
        service={service}
        onChanged={screen.changed}
      />
      <WalletTransfer transfer={screen.transfer} />
    </>
  );
}
