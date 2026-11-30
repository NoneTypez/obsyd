import type { SetInfo } from "../../core/bindings";
import { exportFileName, exportFolderName } from "../../core/export-service";
import { useT } from "../../core/i18n/I18nProvider";
import { Banner } from "../Banner";
import { cls } from "../cls";
import { Icon } from "../Icon";
import styles from "./Export.module.css";
import { ExportGate } from "./ExportGate";
import { ExportPanel } from "./ExportPanel";
import { ExportSetList } from "./ExportSetList";
import * as op from "./export-state";
import type { ExportData } from "./use-export-data";
import type { ExportFlow } from "./use-export-flow";

type Ready = ExportFlow & { form: op.ExportForm; summary: NonNullable<ExportFlow["summary"]> };

function useSummaryLine(flow: Ready): string {
  const { t, plural } = useT();
  const { sets, rows, gated } = flow.summary;
  if (sets === 0) return t("ex2.sum.none");
  const parts = [plural("ex2.sum.sets", sets), plural("ex2.sum.rows", rows)];
  if (gated > 0) parts.push(plural("ex2.sum.secret", gated));
  return parts.join(" · ");
}

/** Where the files go: the system window asks; a folder of the core for several sets (ADR 0022). */
function usePlaceLine(flow: Ready, infos: SetInfo[], date: string): string {
  const { t } = useT();
  const { chosen } = flow.form;
  if (chosen.length > 1) return t("ex2.place.folder", { folder: exportFolderName(date) });
  const set = chosen[0] ?? infos[0]?.set ?? "wallets";
  return t("ex2.place.file", { file: exportFileName(set, date) });
}

/** The form of the export dialog: the warning, the sets, the focused set, the summary and the place. */
export function ExportFormView(props: {
  flow: Ready;
  data: ExportData;
  scope: op.ExportScope | undefined;
  date: string;
}) {
  const { t } = useT();
  const { flow, data } = props;
  const { form, summary, update } = flow;
  const focused = data.infos.find((info) => info.set === form.focus) ?? data.infos[0];
  const summaryLine = useSummaryLine(flow);
  const placeLine = usePlaceLine(flow, data.infos, props.date);
  const gate = (
    <ExportGate
      password={form.password}
      word={form.word}
      wrongPassword={flow.problem === "password"}
      onPassword={(password) => update((f) => ({ ...f, password }))}
      onWord={(word) => update((f) => ({ ...f, word }))}
    />
  );
  return (
    <div className={cls(styles.form)}>
      {summary.gated > 0 ? <Banner>{t("ex2.warn")}</Banner> : null}
      {flow.problem === "failed" ? <Banner>{t("ex2.error")}</Banner> : null}
      <div className={cls(styles.grid)}>
        <ExportSetList
          infos={data.infos}
          form={form}
          summary={summary}
          onSet={(set, on) => update((f) => op.toggleSet(f, set, on))}
          onAllSets={(on) => update((f) => op.setAllSets(f, on))}
          onFocus={(set) => update((f) => ({ ...f, focus: set }))}
          onAllSecrets={(on) => update((f) => op.setAllSecrets(f, data.infos, on))}
          gate={summary.gated > 0 ? gate : null}
        />
        {focused ? (
          <ExportPanel
            info={focused}
            chosen={form.columns[focused.set] ?? []}
            allColumns={summary.allColumns[focused.set] ?? false}
            rows={summary.rowsOf[focused.set] ?? focused.rows}
            scope={props.scope}
            preview={data.previews[focused.set]}
            onColumn={(key, on) => update((f) => op.toggleColumn(f, focused, key, on))}
            onAllColumns={(on) => update((f) => op.setAllColumns(f, focused, on))}
            period={form.periods[focused.set] ?? null}
            onPeriod={(period) => update((f) => op.setPeriod(f, focused.set, period))}
          />
        ) : null}
      </div>
      <p className={cls(styles.sum)} role="status">
        {summaryLine}
      </p>
      <p className={cls(styles.place)}>
        <Icon name="folder" size="sm" />
        <span>{placeLine}</span>
      </p>
    </div>
  );
}
