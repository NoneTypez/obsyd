import type { DepositsService } from "../../../../core/deposits-service";
import { formatNumber } from "../../../../core/format";
import { useT } from "../../../../core/i18n/I18nProvider";
import { Banner } from "../../../../ui/Banner";
import { Button } from "../../../../ui/Button";
import { cls } from "../../../../ui/cls";
import { Dialog } from "../../../../ui/Dialog";
import { Meter } from "../../../../ui/Meter";
import { percentOf } from "./csv-state";
import styles from "./Files.module.css";
import { type PullStep, usePull } from "./use-pull";

function Content(props: { step: PullStep; name: string }) {
  const { t, plural, lang } = useT();
  const { step } = props;
  if (step.kind === "loading") {
    return (
      <div className={cls(styles.progress)}>
        <Meter value={percentOf(step.done, step.total)} label={t("common.progress")} stop={false} />
        <p className={cls(styles.muted)}>
          {t("ex.pull.progress", { done: step.done, total: step.total })}
        </p>
      </div>
    );
  }
  if (step.kind === "failed") return <Banner tone="bad">{t("wl.error.text")}</Banner>;
  if (step.kind === "unsupported") {
    return (
      <>
        <Banner title={t("ex.pull.unsupported.title")}>
          {t("ex.pull.unsupported", { name: props.name })}
        </Banner>
        <p className={cls(styles.muted)}>{t("ex.pull.alt")}</p>
      </>
    );
  }
  const found = formatNumber(lang, step.report.found);
  return (
    <>
      <Banner title={t("ex.pull.partial.title")}>
        {plural("ex.pull.partial", step.report.stillMissing, { found })}
      </Banner>
      <p className={cls(styles.muted)}>{t("ex.pull.partial.note")}</p>
    </>
  );
}

/** «Pull via API» (EX-06): each account asks the exchange for its own deposit addresses; a shared one is never used. */
export function PullDialog(props: {
  service: DepositsService | undefined;
  exchange: string;
  name: string;
  still?: boolean;
  onClose: () => void;
  onPulled: () => void;
  onCsv: () => void;
}) {
  const { t } = useT();
  const step = usePull(props.service, props.exchange, props.onPulled);
  const close = (
    <Button key="close" kind={step.kind === "done" ? "primary" : "ghost"} onClick={props.onClose}>
      {t(step.kind === "loading" ? "common.button.cancel" : "common.button.close")}
    </Button>
  );
  const csv = (
    <Button key="csv" kind="primary" icon="file" onClick={props.onCsv}>
      {t("ex.addr.csv")}
    </Button>
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : props.onClose())}
      autoFocus={props.still !== true}
      size="md"
      icon={step.kind === "done" ? "check" : step.kind === "unsupported" ? "info" : "download"}
      title={t("ex.pull.title", { name: props.name })}
      body={step.kind === "loading" ? t("ex.pull.lead") : ""}
      footer={step.kind === "unsupported" ? [close, csv] : [close]}
    >
      <Content step={step} name={props.name} />
    </Dialog>
  );
}
