import { useState } from "react";
import { Navigate, useParams } from "react-router";
import type { ExchangeRow } from "../../../core/exchanges-service";
import { formatTime } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import type { CardPreset } from "../../../core/stub/stub-exchange-card";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { PageActions } from "../../../ui/PageHead";
import { useReadyHold } from "../../../ui/ReadySignal";
import { Tabs } from "../../../ui/Tabs";
import { type ExchangeInfo, exchangeInfo } from "../exchanges-view";
import { AccountsBody, AccountsToolbar } from "./AccountsTab";
import styles from "./Card.module.css";
import { CardOverlays } from "./CardOverlays";
import { CardSummary } from "./CardSummary";
import { CARD_TABS } from "./card-route";
import { type CardOverlay, useCardOverlays } from "./use-card-overlays";
import { type AccountsLoad, useExchangeCard } from "./use-exchange-card";

/** Export (with the exchange export task), withdrawal and deposit (E06) have no action yet. */
function HeadActions() {
  const { t } = useT();
  return (
    <PageActions>
      <Button icon="download">{t("ex2.btn")}</Button>
      <Button icon="download">{t("ex.action.withdraw")}</Button>
      <Button kind="primary" icon="send">
        {t("ex.action.deposit")}
      </Button>
    </PageActions>
  );
}

/** «{name} is not responding»: the data are those of the last answer (E04 sets the status). */
function DownBanner(props: { info: ExchangeInfo; row: ExchangeRow; onRetry: () => void }) {
  const { t, lang } = useT();
  const time = props.row.updatedAt ? formatTime(lang, props.row.updatedAt) : t("lg.none");
  const retry = (
    <Button icon="refresh" onClick={props.onRetry}>
      {t("common.button.retry")}
    </Button>
  );
  return <Banner action={retry}>{t("ex.down.banner", { name: props.info.name, time })}</Banner>;
}

/** The accounts tab: search, «Add subaccount keys» and the table; a row opens its dialogs over the card. */
function AccountsPanel(props: {
  load: AccountsLoad;
  info: ExchangeInfo;
  preset: CardPreset | undefined;
  onRetry: () => void;
  onOpen: (overlay: CardOverlay) => void;
}) {
  const [query, setQuery] = useState("");
  const { preset, onOpen } = props;
  return (
    <>
      <AccountsToolbar query={query} onQuery={setQuery} onAdd={() => onOpen({ kind: "add" })} />
      <AccountsBody
        load={props.load}
        query={query}
        passphrase={props.info.passphrase}
        onRetry={props.onRetry}
        sort={preset?.sort}
        menuOpen={preset?.overlay === "acc-menu" ? preset.target : undefined}
        actions={{
          rights: (row) => onOpen({ kind: "rights", row }),
          keys: (row) => onOpen({ kind: "keys", row }),
          remove: (row) =>
            onOpen(row.kind === "main" ? { kind: "disconnect" } : { kind: "remove", row }),
        }}
      />
    </>
  );
}

/** The card of one exchange (EX-03, E03): the summary, the tabs (only «Accounts» works until E04, E05 and E07),
 * the accounts with their keys and rights. An unknown exchange, or one without accounts, goes back to the list. */
export function ExchangePage() {
  const info = exchangeInfo(useParams().exchange ?? "");
  if (!info) return <Navigate to="/exchanges" replace />;
  return <Card key={info.id} info={info} />;
}

function Card(props: { info: ExchangeInfo }) {
  const { t } = useT();
  const { info } = props;
  const service = useService("exchanges");
  const dev = useService("dev");
  const preset = dev?.exchangeCard?.exchange === info.id ? dev.exchangeCard : undefined;
  const { summary, accounts, retry, reload } = useExchangeCard(service, info.id);
  const overlays = useCardOverlays(accounts, preset);
  useReadyHold(accounts.kind === "loading" && service !== undefined && dev?.state !== "loading");
  if (accounts.kind === "gone") return <Navigate to="/exchanges" replace />;
  const accountsTab = (
    <AccountsPanel
      load={accounts}
      info={info}
      preset={preset}
      onRetry={retry}
      onOpen={overlays.setOpen}
    />
  );
  const tabs = CARD_TABS.map((tab) => ({
    value: tab,
    label: t(`ex.tab.${tab}`),
    content: tab === "accounts" ? accountsTab : null,
  }));
  return (
    <div className={cls(styles.page)}>
      <HeadActions />
      {summary?.row.status === "down" ? (
        <DownBanner info={info} row={summary.row} onRetry={retry} />
      ) : null}
      <section className={cls(styles.card)}>
        <CardSummary summary={summary} />
        <Tabs
          label={info.name}
          tabs={tabs}
          value="accounts"
          onValueChange={() => undefined}
          className={styles.body}
          panelClassName={styles.panel}
        />
      </section>
      <CardOverlays
        open={overlays.open}
        info={info}
        service={service}
        still={overlays.still}
        onClose={() => overlays.setOpen(null)}
        onChanged={reload}
      />
    </div>
  );
}
