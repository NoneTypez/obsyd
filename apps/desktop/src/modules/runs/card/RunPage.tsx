import { Navigate, useParams } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import type { RunDetail, RunsService } from "../../../core/runs-service";
import { useService } from "../../../core/services";
import { Banner } from "../../../ui/Banner";
import { cls } from "../../../ui/cls";
import { ErrorState } from "../../../ui/ErrorState";
import { PageOwnTitle } from "../../../ui/PageHead";
import { useReadyHold } from "../../../ui/ReadySignal";
import { useNow } from "../../../ui/useNow";
import { runName, usdShort } from "../runs-view";
import { SkeletonRows } from "../SkeletonRows";
import { LiveLog } from "./LiveLog";
import styles from "./RunCard.module.css";
import { RunDialogs } from "./RunDialogs";
import { RunHead } from "./RunHead";
import { RunCounts, RunLimits } from "./RunSummary";
import { bannerOf } from "./run-view";
import { TargetsTable } from "./TargetsTable";
import { useRunActions } from "./use-run-actions";
import { useRunCard } from "./use-run-card";
import { useRunLog } from "./use-run-log";

/** The card of one run (RN-03…05, RN04). A run the list does not have sends the person back to the list. */
export function RunPage() {
  const id = useParams().run ?? "";
  return <RunCard key={id} id={id} />;
}

function RunBanner(props: { detail: RunDetail }) {
  const { t, plural, lang } = useT();
  const view = bannerOf(props.detail);
  if (!view) return null;
  const vars = {
    spent: usdShort(lang, props.detail.spent),
    limit: usdShort(lang, props.detail.limit),
    plugin: props.detail.plugin ?? t("lg.none"),
  };
  const text = view.plural === undefined ? t(view.key, vars) : plural(view.key, view.plural, vars);
  return (
    <Banner icon={view.icon} {...(view.tone ? { tone: view.tone } : {})}>
      {text}
    </Banner>
  );
}

function Body(props: { detail: RunDetail; service: RunsService | undefined }) {
  const { detail } = props;
  const now = useNow();
  const log = useRunLog(props.service, detail.id);
  return (
    <section className={cls(styles.card)}>
      <RunBanner detail={detail} />
      <RunCounts detail={detail} />
      <RunLimits detail={detail} now={now} />
      <div className={cls(styles.cols)}>
        <TargetsTable targets={detail.targets} steps={detail.steps} />
        <LiveLog
          lines={log.lines}
          live={detail.status === "running"}
          more={log.more}
          onOlder={log.readOlder}
        />
      </div>
    </section>
  );
}

function RunCard(props: { id: string }) {
  const { t } = useT();
  const service = useService("runs");
  const opened = useService("dev")?.runCard?.dialog;
  const { row, detail, retry, reload } = useRunCard(service, props.id);
  const ready = detail.kind === "ready" ? detail.detail : undefined;
  const actions = useRunActions(service, ready, { reload, opened });
  useReadyHold(service !== undefined && row.kind === "loading");
  if (row.kind === "gone") return <Navigate to="/runs" replace />;
  return (
    <div className={cls(styles.page)}>
      {row.kind === "ready" ? <PageOwnTitle title={runName(row.row, t("lg.none"))} /> : null}
      {ready ? <RunHead detail={ready} actions={actions} /> : null}
      {detail.kind === "error" ? (
        <section className={cls(styles.card, styles.failed)}>
          <ErrorState
            center
            title={t("rn.err.run.title")}
            text={t("rn.err.run.text")}
            onRetry={retry}
          />
        </section>
      ) : ready ? (
        <Body detail={ready} service={service} />
      ) : (
        <section className={cls(styles.card)}>
          <SkeletonRows rows={3} />
          <SkeletonRows rows={9} />
        </section>
      )}
      {ready ? (
        <RunDialogs detail={ready} actions={actions} autoFocus={opened === undefined} />
      ) : null}
    </div>
  );
}
