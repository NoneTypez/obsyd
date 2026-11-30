import { useId } from "react";
import type { ColumnInfo, ExportPeriod, PreviewSet, SetInfo } from "../../core/bindings";
import { useT } from "../../core/i18n/I18nProvider";
import { Checkbox } from "../Checkbox";
import { cls } from "../cls";
import fieldStyles from "../Field.module.css";
import { Icon } from "../Icon";
import { KeyValue } from "../KeyValue";
import styles from "./Export.module.css";
import { ExportPeriodField } from "./ExportPeriodField";
import { ExportPreview } from "./ExportPreview";
import type { ExportScope } from "./export-state";

/** Wallets and profiles name their rows; every other set counts rows. */
const SCOPE_KEYS: Record<string, string> = { wallets: "wl.exp.scope", profiles: "pr.exp.scope" };

export interface PanelProps {
  info: SetInfo;
  chosen: string[];
  allColumns: boolean;
  rows: number;
  scope: ExportScope | undefined;
  preview: PreviewSet | undefined;
  onColumn: (key: string, on: boolean) => void;
  onAllColumns: (on: boolean) => void;
  /** The period of a set with a time (L02). */
  period: ExportPeriod | null;
  onPeriod: (period: ExportPeriod | null) => void;
}

function useScopeText(info: SetInfo, rows: number, scope: ExportScope | undefined): string {
  const { plural } = useT();
  const base = SCOPE_KEYS[info.set];
  if (!base) return plural("ex2.scope.rows", rows);
  const selected = scope?.set === info.set && scope.ids.length > 0;
  return plural(`${base}.${selected ? "sel" : "all"}`, rows);
}

function ColumnCheck(props: {
  set: string;
  column: ColumnInfo;
  on: boolean;
  onChange: PanelProps["onColumn"];
}) {
  const { t } = useT();
  const { column } = props;
  const label = t(`ex2.col.${column.key}`);
  // A secret column says so to a screen reader; the lock is its picture.
  const lock = column.gated ? (
    <span className={cls(styles.lock)}>
      <Icon name="lock" size="sm" />
    </span>
  ) : undefined;
  return (
    <Checkbox
      id={`xc-${props.set}-${column.key}`}
      label={label}
      {...(column.gated ? { "aria-label": `${label} ${t("ex2.secret.tag")}` } : {})}
      checked={props.on}
      onChange={(on) => props.onChange(column.key, on)}
      extra={lock}
    />
  );
}

/** The right side of the dialog: the focused set, its scope, its columns and the preview. */
export function ExportPanel(props: PanelProps) {
  const { t } = useT();
  const titleId = useId();
  const { info } = props;
  return (
    <section className={cls(styles.panel)} aria-labelledby={titleId}>
      <header>
        <h3 id={titleId} className={cls(styles.title)}>
          {t(`ex2.ds.${info.set}`)}
        </h3>
        <p className={cls(styles.note)}>{t(`ex2.ds.${info.set}.note`)}</p>
      </header>
      <KeyValue
        rows={[{ key: t("wl.exp.scope"), value: useScopeText(info, props.rows, props.scope) }]}
      />
      {info.period ? (
        <ExportPeriodField set={info.set} period={props.period} onPeriod={props.onPeriod} />
      ) : null}
      <div className={cls(fieldStyles.field)}>
        <span className={cls(fieldStyles.label)}>{t("ex2.cols")}</span>
        <Checkbox
          id={`xca-${info.set}`}
          label={t("ex2.cols.all")}
          checked={props.allColumns}
          onChange={props.onAllColumns}
        />
        <div className={cls(styles.cols)}>
          {info.columns.map((column) => (
            <ColumnCheck
              key={column.key}
              set={info.set}
              column={column}
              on={props.chosen.includes(column.key)}
              onChange={props.onColumn}
            />
          ))}
        </div>
      </div>
      <div className={cls(fieldStyles.field)}>
        <span className={cls(fieldStyles.label)}>{t("wl.exp.preview")}</span>
        <ExportPreview columns={info.columns} chosen={props.chosen} preview={props.preview} />
      </div>
    </section>
  );
}
