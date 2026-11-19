import type { ColumnInfo, PreviewSet } from "../../core/bindings";
import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../cls";
import styles from "./Preview.module.css";

/**
 * The header line exactly as the file will have it, then the first row as "column: value" (a table would run past
 * the box). A gated cell is never filled: the core writes it, the window shows that it will.
 */
export function ExportPreview(props: {
  columns: ColumnInfo[];
  chosen: string[];
  preview: PreviewSet | undefined;
}) {
  const { t } = useT();
  const use = props.columns.filter((column) => props.chosen.includes(column.key));
  if (use.length === 0) {
    return (
      <div className={cls(styles.preview)} data-testid="export-preview">
        <p className={cls(styles.none)}>{t("ex2.cols.none")}</p>
      </div>
    );
  }
  const row = props.preview?.rows[0];
  const cellOf = (key: string) => {
    const index = props.preview?.columns.indexOf(key) ?? -1;
    return index < 0 ? undefined : row?.[index];
  };
  return (
    <div className={cls(styles.preview)} data-testid="export-preview">
      <p className={cls(styles.head)}>{use.map((column) => column.key).join(",")}</p>
      <dl className={cls(styles.record)}>
        {use.map((column) => (
          <div key={column.key}>
            <dt>{column.key}</dt>
            {column.gated ? (
              <dd className={cls(styles.muted)}>{t("wl.exp.preview.key")}</dd>
            ) : (
              <dd>
                <pre className={cls(styles.cell)}>{cellOf(column.key) ?? ""}</pre>
              </dd>
            )}
          </div>
        ))}
      </dl>
    </div>
  );
}
