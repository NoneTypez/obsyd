import { formatNumber } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { cls } from "../../../ui/cls";
import { Pill } from "../../../ui/Pill";
import table from "../SettingsTable.module.css";
import styles from "./Data.module.css";
import type { DataRow } from "./data-view";

function Line(props: { row: DataRow }) {
  const { t, plural, lang } = useT();
  const { row } = props;
  const name = t(`ex2.ds.${row.set}`);
  const what = t(`ex2.ds.${row.set}.note`);
  return (
    <tr>
      <td>
        <span className={cls(table.ellipsis)} title={name}>
          {name}
        </span>
      </td>
      <td className={cls(table.muted)}>
        <span className={cls(table.ellipsis)} title={what}>
          {what}
        </span>
      </td>
      <td className={cls(table.right)}>{formatNumber(lang, row.rows)}</td>
      <td className={cls(table.right, styles.secret)}>
        {row.secret > 0 ? (
          <Pill icon="lock">{plural("st.data.secret", row.secret)}</Pill>
        ) : (
          <span className={cls(table.muted)}>{t("st.data.none")}</span>
        )}
      </td>
    </tr>
  );
}

/** The data sets of the core (ST-10): what each holds, its rows and its secret columns. */
export function DataTable(props: { rows: DataRow[]; labelledBy: string }) {
  const { t } = useT();
  return (
    <table className={cls(table.table)} aria-labelledby={props.labelledBy}>
      <colgroup>
        {[styles.name, styles.what, styles.rows, styles.secret].map((c) => (
          <col key={c} className={cls(c)} />
        ))}
      </colgroup>
      <thead>
        <tr>
          <th scope="col">{t("st.data.col.set")}</th>
          <th scope="col">{t("st.data.col.what")}</th>
          <th scope="col" className={cls(table.right)}>
            {t("st.data.col.rows")}
          </th>
          <th scope="col" className={cls(table.right)}>
            {t("st.data.col.secret")}
          </th>
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row) => (
          <Line key={row.set} row={row} />
        ))}
      </tbody>
    </table>
  );
}
