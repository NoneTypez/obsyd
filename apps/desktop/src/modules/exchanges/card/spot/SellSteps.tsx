import { useT } from "../../../../core/i18n/I18nProvider";
import { Banner } from "../../../../ui/Banner";
import { Button } from "../../../../ui/Button";
import { cls } from "../../../../ui/cls";
import { Meter } from "../../../../ui/Meter";
import { SumBox } from "../../../../ui/Reveal";
import { Skeleton } from "../../../../ui/Skeleton";
import { TextField } from "../../../../ui/TextField";
import { refusalKey, usdText } from "./order-state";
import { PreviewTable, RunTable } from "./SellTables";
import styles from "./Spot.module.css";
import { doneCount, failedOrders, runKind, type SaleStep } from "./sell-state";

/** The preview while the core reads it, its refusal, or the table. */
export function PreviewBody(props: { step: Extract<SaleStep, { kind: "preview" }> }) {
  const { t } = useT();
  if (props.step.preview) return <PreviewTable preview={props.step.preview} />;
  if (props.step.error !== undefined)
    return <Banner tone="bad">{t(refusalKey(props.step.error))}</Banner>;
  return <Skeleton width="100%" />;
}

/** The orders and the proceeds, and the number to type. */
export function ConfirmBody(props: {
  id: string;
  step: Extract<SaleStep, { kind: "confirm" }>;
  onType: (typed: string) => void;
}) {
  const { t, lang } = useT();
  const { preview, typed, error } = props.step;
  return (
    <div className={cls(styles.form)}>
      <SumBox
        rows={[
          { key: t("ex.sell.confirm.orders"), value: String(preview.orders) },
          { key: t("ex.sell.confirm.proceeds"), value: usdText(lang, preview.net) },
        ]}
      />
      <TextField
        id={`${props.id}-typed`}
        label={t("ex.sell.confirm.prompt")}
        mono
        autoComplete="off"
        inputMode="numeric"
        value={typed}
        onChange={(event) => props.onType(event.target.value)}
      />
      {error !== undefined ? <Banner tone="bad">{t(refusalKey(error))}</Banner> : null}
    </div>
  );
}

/** The run: the meter while it goes, then «N orders failed» or «All orders were filled», then the assets. */
export function RunBody(props: { step: Extract<SaleStep, { kind: "run" }> }) {
  const { t, plural } = useT();
  const { preview, statuses, report } = props.step;
  const kind = runKind(statuses, report);
  const total = preview.rows.length;
  const done = doneCount(statuses);
  const progress = t("wl.q.progress", { done, total });
  let head = <Banner tone="ok">{t("ex.sell.done")}</Banner>;
  if (kind === "progress") {
    head = (
      <div className={cls(styles.progress)}>
        <Meter value={total === 0 ? 0 : (done / total) * 100} label={progress} stop={false} />
        <p className={cls(styles.muted)}>{progress}</p>
      </div>
    );
  }
  if (kind === "partial")
    head = <Banner>{plural("ex.sell.partial", failedOrders(statuses, report))}</Banner>;
  return (
    <div className={cls(styles.form)}>
      {head}
      <RunTable preview={preview} statuses={statuses} />
    </div>
  );
}

/** «Stop» while the orders go; «Close» (and «Retry failed» after a failure) once they ended. */
export function RunFooter(props: {
  kind: "progress" | "partial" | "done";
  onStop: () => void;
  onClose: () => void;
  onRetry: () => void;
}) {
  const { t } = useT();
  if (props.kind === "progress") {
    return (
      <Button kind="danger" icon="stop" onClick={props.onStop}>
        {t("ex.sell.stop")}
      </Button>
    );
  }
  const close = (
    <Button kind={props.kind === "done" ? "primary" : "ghost"} onClick={props.onClose}>
      {t("common.button.close")}
    </Button>
  );
  if (props.kind === "done") return close;
  return (
    <>
      {close}
      <Button kind="primary" icon="refresh" onClick={props.onRetry}>
        {t("wl.q.retry")}
      </Button>
    </>
  );
}
