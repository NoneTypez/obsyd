import { useT } from "../../core/i18n/I18nProvider";
import type { Lang } from "../../core/i18n/lang";
import { cls } from "../../ui/cls";
import { Segmented } from "../../ui/Segmented";
import { SettingRow } from "./SettingRow";
import styles from "./Settings.module.css";
import { UpdateRow } from "./UpdateRow";
import { useLanguageChoice } from "./use-language-choice";

const LANGS: readonly Lang[] = ["en", "ru"];

/** «General» (ST-01): the language of the interface, applied at once, English by default; the version (U01). */
export function GeneralTab() {
  const { t } = useT();
  const { lang, choose } = useLanguageChoice();
  return (
    <div className={cls(styles.rows)}>
      <SettingRow label={t("st.gen.lang")} hint={t("st.gen.lang.hint")}>
        <Segmented
          label={t("st.gen.lang.aria")}
          value={lang}
          options={LANGS.map((value) => ({ value, label: t(`common.lang.${value}`) }))}
          onChange={choose}
        />
      </SettingRow>
      <UpdateRow />
    </div>
  );
}
