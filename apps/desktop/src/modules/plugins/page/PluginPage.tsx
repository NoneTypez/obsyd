import { Navigate, useNavigate, useParams } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import type { PluginRow } from "../../../core/plugins-service";
import { useService } from "../../../core/services";
import { cls } from "../../../ui/cls";
import { ErrorState } from "../../../ui/ErrorState";
import { PageOwnTitle } from "../../../ui/PageHead";
import { useReadyHold } from "../../../ui/ReadySignal";
import { CardDialogs, HeadActions } from "./CardHead";
import styles from "./Page.module.css";
import { Panel, SkeletonRows } from "./Panel";
import { PluginSummary } from "./PluginSummary";
import { ManifestPanel, RequestsPanel } from "./RequestPanels";
import { RunsPanel } from "./RunsPanel";
import { UsedPanel } from "./UsePanels";
import { useCardActions } from "./use-card-actions";
import { type PageLoad, usePluginPage } from "./use-plugin-page";

/** Every panel in its place while the plugin loads (prototype `pl__sk`). */
function Loading() {
  const { t } = useT();
  return (
    <div className={cls(styles.grid)}>
      <section className={cls(styles.card, styles.sum)}>
        <SkeletonRows />
      </section>
      {[
        ["pl.req.title", "pl.man.title"],
        ["pl.used.title", "pl.runs.title"],
      ].map((column) => (
        <div key={column[0]} className={cls(styles.col)}>
          {column.map((title) => (
            <Panel key={title} title={t(title)}>
              <SkeletonRows />
            </Panel>
          ))}
        </div>
      ))}
    </div>
  );
}

function Body(props: { row: PluginRow; load: PageLoad }) {
  const { row, load } = props;
  if (load.kind !== "ready") return <Loading />;
  const { page } = load;
  return (
    <div className={cls(styles.grid)}>
      <PluginSummary row={row} used={page.used.length} />
      <div className={cls(styles.col)}>
        <RequestsPanel row={row} />
        <ManifestPanel row={row} entry={page.entry} />
      </div>
      <div className={cls(styles.col)}>
        <UsedPanel page={page} />
        <RunsPanel page={page} />
      </div>
    </div>
  );
}

/** The card of one plugin (PL-02, PL05): what it is, what it asks for, where it is used and its runs. A plugin
 * that does not exist sends the person back to the list. */
export function PluginPage() {
  const id = useParams().plugin ?? "";
  return <PluginCard key={id} id={id} />;
}

function PluginCard(props: { id: string }) {
  const { t } = useT();
  const service = useService("plugins");
  const state = useService("dev")?.state;
  const navigate = useNavigate();
  const { row, page, retry, reload } = usePluginPage(service, props.id);
  const ready = row.kind === "ready" ? row.row : undefined;
  const actions = useCardActions(service, ready, reload);
  const waiting = row.kind === "loading" || (page.kind === "loading" && state !== "loading");
  useReadyHold(service !== undefined && waiting);
  if (row.kind === "gone") return <Navigate to="/plugins" replace />;
  return (
    <div className={cls(styles.page)}>
      {ready ? <PageOwnTitle title={ready.name} /> : null}
      {ready && page.kind !== "error" ? <HeadActions row={ready} actions={actions} /> : null}
      {page.kind === "error" ? (
        <section className={cls(styles.card, styles.failed)}>
          <ErrorState
            center
            title={t("pl.error.card.title")}
            text={t("pl.error.card.text")}
            onRetry={retry}
          />
        </section>
      ) : ready ? (
        <Body row={ready} load={page} />
      ) : (
        <Loading />
      )}
      {ready ? (
        <CardDialogs
          row={ready}
          service={service}
          actions={actions}
          onDone={reload}
          onDeleted={() => navigate("/plugins")}
        />
      ) : null}
    </div>
  );
}
