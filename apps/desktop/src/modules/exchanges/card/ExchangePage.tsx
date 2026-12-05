import { type MouseEvent, useState } from "react";
import { Navigate, useParams } from "react-router";
import type { ExchangeRow } from "../../../core/exchanges-service";
import { formatTime } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { ExportButton, useExportStill } from "../../../ui/export/ExportButton";
import { PageActions, PageOwnTitle } from "../../../ui/PageHead";
import { useReadyHold } from "../../../ui/ReadySignal";
import { type ExchangeInfo, exchangeInfo, infoOf } from "../exchanges-view";
import { useExchanges } from "../use-exchanges";
import styles from "./Card.module.css";
import { CardOverlays } from "./CardOverlays";
import { CardSummary } from "./CardSummary";
import { CardTabs } from "./CardTabs";
import { type CardTab, cardTabs, exportSetOf } from "./card-route";
import { useExchangeRefresh } from "./use-balances";
import { type CardOverlay, useCardOverlays } from "./use-card-overlays";
import { useExchangeCard } from "./use-exchange-card";

/** «Export CSV» ticks the set of the open tab (O02); «Withdraw to wallet» and «Deposit to exchange» open the
 * transfer dialog (E06) for every wallet with its own deposit address here; an exchange without withdrawals in the
 * core has the first off. */
function HeadActions(props: {
  info: ExchangeInfo;
  tab: CardTab;
  onOpen: (overlay: CardOverlay) => void;
}) {
  const { t } = useT();
  const set = exportSetOf(props.tab);
  const transfer = (direction: "withdraw" | "deposit") => (event: MouseEvent<HTMLElement>) =>
    props.onOpen({ kind: "transfer", direction, opener: event.currentTarget });
  return (
    <PageActions>
      <ExportButton start={{ sets: [set], focus: set }} still={useExportStill("exchange")} />
      {props.info.own ? null : (
        <>
          <Button
            icon="download"
            disabled={props.info.withdrawals === false}
            onClick={transfer("withdraw")}
          >
            {t("ex.action.withdraw")}
          </Button>
          <Button kind="primary" icon="send" onClick={transfer("deposit")}>
            {t("ex.action.deposit")}
          </Button>
        </>
      )}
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

/** The tab the route names when the exchange has it; anything else opens the accounts. */
function tabOf(name: string | undefined, info: ExchangeInfo): CardTab {
  return cardTabs(info).find((tab) => tab === name) ?? "accounts";
}

/** The card of one exchange (EX-03, E03–E05, E07): the summary and the four tabs (the route names one): the
 * accounts with their keys and rights, the balances of an account, the deposit addresses, the spot assets with
 * orders and sales. An unknown exchange, or one without accounts, goes back to the list. */
export function ExchangePage() {
  const id = useParams().exchange ?? "";
  const info = exchangeInfo(id);
  if (info) return <Card key={info.id} info={info} />;
  if (!id.startsWith("adapter:")) return <Navigate to="/exchanges" replace />;
  return <OwnExchange key={id} id={id} />;
}

/** An own exchange (E09b): named by the core's list, which also says whether it is known; the page names itself. */
function OwnExchange(props: { id: string }) {
  const service = useService("exchanges");
  const { load } = useExchanges(service);
  useReadyHold(load.kind === "loading" && service !== undefined);
  if (load.kind === "loading") return null;
  const info = load.kind === "ready" ? infoOf(load.list, props.id) : undefined;
  if (!info) return <Navigate to="/exchanges" replace />;
  return (
    <>
      <PageOwnTitle title={info.name} />
      <Card info={info} />
    </>
  );
}

function Card(props: { info: ExchangeInfo }) {
  const { info } = props;
  const tab = tabOf(useParams().tab, info);
  const service = useService("exchanges");
  const dev = useService("dev");
  const preset = dev?.exchangeCard?.exchange === info.id ? dev.exchangeCard : undefined;
  const { summary, accounts, retry, reload } = useExchangeCard(service, info.id);
  const [version, setVersion] = useState(0);
  const refresh = useExchangeRefresh(service, info.id, () => {
    reload();
    setVersion((v) => v + 1);
  });
  const overlays = useCardOverlays(accounts, preset);
  const loadingHere = tab === "accounts" && dev?.state !== "loading";
  useReadyHold(accounts.kind === "loading" && service !== undefined && loadingHere);
  if (accounts.kind === "gone") return <Navigate to="/exchanges" replace />;
  return (
    <div className={cls(styles.page)}>
      <HeadActions info={info} tab={tab} onOpen={overlays.setOpen} />
      {summary?.row.status === "down" ? (
        <DownBanner info={info} row={summary.row} onRetry={refresh.run} />
      ) : null}
      <section className={cls(styles.card)}>
        <CardSummary summary={summary} />
        <CardTabs
          tab={tab}
          info={info}
          accounts={accounts}
          service={service}
          preset={preset}
          refresh={refresh}
          version={version}
          onRetry={retry}
          onOpen={overlays.setOpen}
          onChanged={reload}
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
