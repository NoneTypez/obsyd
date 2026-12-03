import { useT } from "../../../core/i18n/I18nProvider";
import type { TokensPreset } from "../../../core/stub/stub-wallet-tokens";
import type { WalletRow, WalletsService } from "../../../core/wallets-service";
import { chainOf } from "../../../ui/brand/chains";
import { Logo } from "../../../ui/brand/Logo";
import { cls } from "../../../ui/cls";
import { Drawer } from "../../../ui/Drawer";
import { ErrorState } from "../../../ui/ErrorState";
import { Icon } from "../../../ui/Icon";
import { Skeleton } from "../../../ui/Skeleton";
import { Tabs } from "../../../ui/Tabs";
import { shortAddress } from "../wallets-view";
import { HistoryTable } from "./HistoryTable";
import styles from "./Panel.module.css";
import { PanelAddress, PanelSummary } from "./PanelHead";
import { TokensTab } from "./tokens/TokensTab";
import { type PanelLoad, useWalletPanel } from "./use-wallet-panel";

export type PanelTab = "tokens" | "history";

// The placeholder rows of the reference panel: six rows, five lines.
const SKELETON_ROWS = 6;
const SKELETON_LINES = ["4%", "34%", "14%", "20%", "12%"];

function Loading() {
  return (
    <div>
      {Array.from({ length: SKELETON_ROWS }, (_, row) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholder rows
        <div key={row} className={cls(styles.skelrow)}>
          {SKELETON_LINES.map((width) => (
            <Skeleton key={width} width={width} />
          ))}
        </div>
      ))}
    </div>
  );
}

function TabBody(props: { tab: PanelTab; load: PanelLoad; onRetry: () => void; tokens: Tokens }) {
  const { t } = useT();
  const { load } = props;
  if (load.kind === "loading") return <Loading />;
  if (load.kind === "error") {
    const text = t("wl.panel.error");
    return <ErrorState center title={t("wl.error.title")} text={text} onRetry={props.onRetry} />;
  }
  if (props.tab === "tokens") return <TokensTab panel={load.panel} {...props.tokens} />;
  if (load.panel.history.length > 0) return <HistoryTable history={load.panel.history} />;
  return (
    <div className={cls(styles.empty)}>
      <Icon name="clock" />
      <p>{t("wl.panel.noHistory")}</p>
    </div>
  );
}

type Tokens = Omit<Parameters<typeof TokensTab>[0], "panel">;

/** The panel of one wallet (WL-02): its value and profile, then its tokens and its history in two tabs. */
export function WalletPanel(props: {
  row: WalletRow;
  /** «Show key» opens the key dialog over the panel (W05). */
  onKey?: ((walletId: string) => void) | undefined;
  /** «Send» opens the transfer dialog over the panel (W07). */
  onSend?: ((walletId: string, opener: HTMLElement) => void) | undefined;
  service: WalletsService | undefined;
  tab: PanelTab;
  /** Opened by a reference state: the focus stays put for the still shot. */
  still: boolean;
  /** What a state of the stub core opens over the tokens tab (W11). */
  tokens?: TokensPreset | undefined;
  onClose: () => void;
  onRefreshed: () => void;
  returnFocus: () => HTMLElement | null;
}) {
  const { t } = useT();
  const { row } = props;
  const { load, busy, retry, refresh, choose } = useWalletPanel(
    props.service,
    row.id,
    props.onRefreshed,
  );
  const chain = chainOf(row.chain);
  const tokens: Tokens = {
    walletId: row.id,
    evm: row.chain === "evm",
    service: props.service,
    start: props.tokens,
    onChoose: (network, token, hidden) => void choose(network, token, hidden),
    onAdded: () => void refresh(),
  };
  const body = (tab: PanelTab) => <TabBody tab={tab} load={load} onRetry={retry} tokens={tokens} />;
  return (
    <Drawer
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      returnFocus={props.returnFocus}
      autoFocus={!props.still}
      size="lg"
      title={row.label || shortAddress(row.address)}
      lead={chain.logo ? <Logo name={chain.logo} size="lg" /> : undefined}
      subtitle={<PanelAddress row={row} />}
      top={
        <PanelSummary
          row={row}
          busy={busy}
          onRefresh={() => void refresh()}
          onKey={props.onKey ? () => props.onKey?.(row.id) : undefined}
          onSend={props.onSend ? (opener) => props.onSend?.(row.id, opener) : undefined}
        />
      }
    >
      <Tabs
        className={cls(styles.tabs)}
        label={row.label || shortAddress(row.address)}
        defaultValue={props.tab}
        tabs={[
          { value: "tokens", label: t("wl.panel.tokens"), content: body("tokens") },
          { value: "history", label: t("wl.panel.history"), content: body("history") },
        ]}
      />
    </Drawer>
  );
}
