import type { DepositsService } from "../../../../core/deposits-service";
import { formatNumber, formatPercent } from "../../../../core/format";
import { useT } from "../../../../core/i18n/I18nProvider";
import { Button } from "../../../../ui/Button";
import { cls } from "../../../../ui/cls";
import { Dialog } from "../../../../ui/Dialog";
import { Icon } from "../../../../ui/Icon";
import { Meter } from "../../../../ui/Meter";
import { Pill } from "../../../../ui/Pill";
import { csvReasonKey } from "./addresses-view";
import { allRejected, type CsvStart, type CsvStep, percentOf } from "./csv-state";
import styles from "./Files.module.css";
import { useCsv } from "./use-csv";

function FileRow(props: { name: string; lines: number }) {
  const { plural } = useT();
  return (
    <div className={cls(styles.file)}>
      <Icon name="file" />
      <span className={cls(styles.name)}>{props.name}</span>
      <span className={cls(styles.muted)}>{plural("wl.imp.lines", props.lines)}</span>
    </div>
  );
}

function Columns() {
  const { t } = useT();
  return (
    <div className={cls(styles.field)}>
      <span className={cls(styles.label)}>{t("ex.csv.format")}</span>
      <p className={cls(styles.code)}>{t("ex.csv.columns")}</p>
    </div>
  );
}

function Reading(props: { done: number; total: number }) {
  const { t, lang } = useT();
  const percent = percentOf(props.done, props.total);
  return (
    <div className={cls(styles.progress)}>
      <Meter value={percent} label={t("common.progress")} stop={false} />
      <p className={cls(styles.muted)}>
        {t("wl.imp.loading", { percent: formatPercent(lang, percent / 100) })}
      </p>
    </div>
  );
}

/** The counts and every refused row by its line and reason; no address is shown. */
function Report(props: { step: Extract<CsvStep, { kind: "report" }> }) {
  const { t, lang } = useT();
  const { report } = props.step;
  const count = (n: number) => ({ count: formatNumber(lang, n) });
  const refused = report.refused.length;
  return (
    <>
      <div className={cls(styles.stats)}>
        <Pill
          kind={allRejected(report) ? "failed" : "done"}
          icon={allRejected(report) ? "alert" : "check"}
        >
          {t("wl.imp.accepted", count(report.accepted))}
        </Pill>
        <Pill {...(refused > 0 ? { kind: "failed" as const } : {})} icon="alert">
          {t("wl.imp.rejected", count(refused))}
        </Pill>
      </div>
      <ul className={cls(styles.rejects)}>
        {report.refused.map((row) => (
          <li key={row.line} className={cls(styles.reject)}>
            <span className={cls(styles.line)}>{t("wl.imp.line", { line: row.line })}</span>
            <span>{t(csvReasonKey(row.reason))}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Body(props: { step: CsvStep; onPick: () => void }) {
  const { t } = useT();
  const { step } = props;
  if (step.kind === "report") return <Report step={step} />;
  const failed =
    "failed" in step && step.failed ? (
      <p className={cls(styles.failed)}>{t("wl.error.text")}</p>
    ) : null;
  if (step.kind === "pick") {
    return (
      <>
        <Button block size="lg" icon="folder" onClick={props.onPick}>
          {t("wl.imp.choose")}
        </Button>
        <Columns />
        {failed}
      </>
    );
  }
  return (
    <>
      <FileRow name={step.file.name} lines={step.file.lines} />
      {step.kind === "loading" ? <Reading done={step.done} total={step.total} /> : <Columns />}
      {failed}
    </>
  );
}

/** «Import CSV» (EX-05): the core reads the chosen file; the report lists refused rows by line, without addresses. */
export function CsvDialog(props: {
  service: DepositsService | undefined;
  exchange: string;
  start?: CsvStart | undefined;
  still?: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const { t } = useT();
  const flow = useCsv(props);
  const { step } = flow;
  const close = () => {
    flow.close();
    props.onClose();
  };
  const report = step.kind === "report" ? step.report : null;
  const none = report !== null && allRejected(report);
  const footer =
    step.kind === "report"
      ? [
          <Button key="close" kind="primary" onClick={close}>
            {t("common.button.close")}
          </Button>,
        ]
      : step.kind === "loading"
        ? [
            <Button key="cancel" kind="ghost" onClick={close}>
              {t("common.button.cancel")}
            </Button>,
          ]
        : [
            <Button key="cancel" kind="ghost" onClick={close}>
              {t("common.button.cancel")}
            </Button>,
            <Button
              key="run"
              kind="primary"
              disabled={step.kind !== "selected"}
              onClick={() => (step.kind === "selected" ? void flow.run(step.file) : undefined)}
            >
              {t("wl.imp.run")}
            </Button>,
          ];
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : close())}
      autoFocus={props.still !== true}
      size="md"
      icon={report ? (none ? "alert" : "check") : "file"}
      tone={none ? "danger" : "default"}
      title={t(report ? "ex.csv.report" : "ex.csv.title")}
      body={t(report ? (none ? "ex.csv.allrej" : "ex.csv.reportNote") : "ex.csv.lead")}
      footer={footer}
    >
      <Body step={step} onPick={() => void flow.pick()} />
    </Dialog>
  );
}
