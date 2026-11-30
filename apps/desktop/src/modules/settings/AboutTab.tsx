import { useId } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import { Banner } from "../../ui/Banner";
import { BrandLockup } from "../../ui/brand/BrandLockup";
import { cls } from "../../ui/cls";
import { LicensesTable } from "./LicensesTable";
import { SettingRow } from "./SettingRow";
import styles from "./Settings.module.css";
import { useVersion } from "./use-version";

/** «About» (ST-09): the marks, the version of the build and the licenses of the fonts and logos. */
export function AboutTab() {
  const { t } = useT();
  const version = useVersion();
  const titleId = useId();
  return (
    <>
      <BrandLockup
        label={t("brand.name")}
        layout="horizontal"
        weight="thin"
        className={cls(styles.brand)}
      />
      <div className={cls(styles.rows)}>
        <SettingRow label={t("st.about.version")} hint={t("st.about.data")}>
          <span className={cls(styles.mono)}>{version ?? t("lg.none")}</span>
        </SettingRow>
      </div>
      <section className={cls(styles.sec)} aria-labelledby={titleId}>
        <h2 id={titleId} className={cls(styles.secTitle)}>
          {t("st.about.lic.title")}
        </h2>
        <LicensesTable labelledBy={titleId} />
        <Banner>{t("st.about.warn")}</Banner>
      </section>
    </>
  );
}
