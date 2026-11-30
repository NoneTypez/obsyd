import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../../ui/cls";
import styles from "./LicensesTable.module.css";
import { LICENSES, MONOGRAMS } from "./licenses";

/** The fonts and marks the window ships with their licenses; the monograms have none (prototype `about`). */
export function LicensesTable(props: { labelledBy: string }) {
  const { t } = useT();
  return (
    <table className={cls(styles.table)} aria-labelledby={props.labelledBy}>
      <colgroup>
        <col className={cls(styles.name)} />
        <col className={cls(styles.what)} />
        <col className={cls(styles.license)} />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">{t("st.about.col.name")}</th>
          <th scope="col">{t("st.about.col.what")}</th>
          <th scope="col">{t("st.about.col.license")}</th>
        </tr>
      </thead>
      <tbody>
        {LICENSES.map((item) => (
          <tr key={item.id}>
            <td>
              <span className={cls(styles.ellipsis)}>{item.name}</span>
            </td>
            <td className={cls(styles.muted)}>
              <span className={cls(styles.ellipsis)}>{t(`st.about.what.${item.id}`)}</span>
            </td>
            <td className={cls(styles.mono)}>
              <span className={cls(styles.ellipsis)}>{item.license}</span>
            </td>
          </tr>
        ))}
        <tr>
          <td>
            <span className={cls(styles.ellipsis)}>{MONOGRAMS.join(", ")}</span>
          </td>
          <td className={cls(styles.muted)} colSpan={2}>
            <span className={cls(styles.ellipsis)}>{t("st.about.what.mono")}</span>
          </td>
        </tr>
      </tbody>
    </table>
  );
}
