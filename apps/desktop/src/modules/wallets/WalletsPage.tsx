import { useMemo, useState } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { PageActions } from "../../ui/PageHead";
import { useReadyHold } from "../../ui/ReadySignal";
import { useWallets } from "./use-wallets";
import styles from "./Wallets.module.css";
import { WalletsBody } from "./WalletsBody";
import { useWalletsOverlays, WalletsOverlays } from "./WalletsOverlays";
import { WalletsToolbar } from "./WalletsToolbar";
import { filterWallets, type Owner } from "./wallets-view";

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
  const overlays = useWalletsOverlays(preset);
  const rows = useMemo(
    () => (load.kind === "ready" ? filterWallets(load.rows, { owner, query }) : []),
    [load, owner, query],
  );
  // The tools wait for the list; the reference loading state never gets one, so it is shown as it is.
  useReadyHold(load.kind === "loading" && service !== undefined && dev?.state !== "loading");

  return (
    <>
      <HeadActions onGenerate={overlays.openGenerate} onImport={overlays.openImport} />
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
          onOpen={overlays.openPanel}
          onGenerate={overlays.openGenerate}
          onImport={overlays.openImport}
          selected={preset?.selected}
          sort={preset?.sort}
        />
      </section>
      <WalletsOverlays overlays={overlays} load={load} service={service} reload={reload} />
    </>
  );
}
