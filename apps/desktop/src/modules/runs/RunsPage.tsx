import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { EmptyState } from "../../ui/EmptyState";
import { ErrorState } from "../../ui/ErrorState";
import { ExportButton, useExportStill } from "../../ui/export/ExportButton";
import { PageActions } from "../../ui/PageHead";
import { useReadyHold } from "../../ui/ReadySignal";
import { ActiveRuns } from "./ActiveRuns";
import { HistoryCard } from "./HistoryCard";
import styles from "./Runs.module.css";
import { filterHistory, type RunFilter, splitRuns } from "./runs-view";
import { type RunsLoad, useRuns } from "./use-runs";

/** No runs at all, or a list that could not be read: one card in place of both. */
function Bare(props: { load: RunsLoad; onRetry: () => void; onNew: () => void }) {
  const { t } = useT();
  const body =
    props.load.kind === "error" ? (
      <ErrorState
        center
        title={t("rn.error.title")}
        text={t("rn.error.text")}
        onRetry={props.onRetry}
      />
    ) : (
      <EmptyState
        center
        icon="runs"
        title={t("rn.empty.title")}
        text={t("rn.empty.text")}
        action={
          <Button kind="primary" icon="plus" onClick={props.onNew}>
            {t("rn.new")}
          </Button>
        }
      />
    );
  return (
    <section className={cls(styles.card, styles.history)}>
      <div className={cls(styles.pad, styles.page, props.load.kind !== "error" && styles.capped)}>
        {body}
      </div>
    </section>
  );
}

/**
 * The runs screen (RN-01, RN02): the runs that go on as cards with «Pause»/«Resume», the history with search,
 * status filter, sorting and a menu per row; «New run» opens the wizard (RN03). «Export CSV» (O02), the run card
 * (RN04) and the log (L01) have no action until their tasks (Q55).
 */
export function RunsPage() {
  const { t } = useT();
  const service = useService("runs");
  const dev = useService("dev");
  const preset = dev?.runs;
  const { load, retry, control } = useRuns(service);
  const [filter, setFilter] = useState<RunFilter>(preset?.filter ?? "all");
  const [query, setQuery] = useState("");
  // The tools wait for the list; the reference loading state never gets one, so it is shown as it is.
  useReadyHold(load.kind === "loading" && service !== undefined && dev?.state !== "loading");
  const split = useMemo(() => (load.kind === "ready" ? splitRuns(load.rows) : undefined), [load]);
  const history = useMemo(
    () => (split ? filterHistory(split.history, filter, query) : undefined),
    [split, filter, query],
  );
  const navigate = useNavigate();
  const openNew = () => navigate("/runs/new");
  const bare = load.kind === "error" || (load.kind === "ready" && load.rows.length === 0);
  return (
    <>
      <PageActions>
        <ExportButton start={{ sets: ["runs"], focus: "runs" }} still={useExportStill("runs")} />
        <Button kind="primary" icon="plus" onClick={openNew}>
          {t("rn.new")}
        </Button>
      </PageActions>
      {bare ? (
        <Bare load={load} onRetry={retry} onNew={openNew} />
      ) : (
        <>
          <ActiveRuns rows={split?.active} onControl={(row) => void control(row)} />
          <HistoryCard
            rows={history}
            query={query}
            onQuery={setQuery}
            filter={filter}
            onFilter={setFilter}
            sort={preset?.sort}
            menuOpen={preset?.menuOpen}
          />
        </>
      )}
    </>
  );
}
