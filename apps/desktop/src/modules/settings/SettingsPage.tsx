import { Navigate, useParams } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../../ui/cls";
import { AboutTab } from "./AboutTab";
import { GeneralTab } from "./GeneralTab";
import styles from "./Settings.module.css";
import { SettingsNav } from "./SettingsNav";
import { sectionOf, sectionPath } from "./sections";

/**
 * The settings (S01): the panel of sections and the card of the open one (prototype `O.screens.settings`). The tab
 * is in the path (`/settings/:tab?`); a tab of a later task or an unknown one goes to the general tab.
 */
export function SettingsPage() {
  const { t } = useT();
  const { tab } = useParams();
  const section = sectionOf(tab);
  if (tab !== undefined && sectionPath(section) !== `/settings/${tab}`) {
    return <Navigate to={sectionPath(section)} replace />;
  }
  return (
    <div className={cls(styles.layout)}>
      <SettingsNav current={section} />
      <section className={cls(styles.card)} aria-labelledby="settings-title">
        <div className={cls(styles.head)}>
          <h2 id="settings-title" className={cls(styles.title)}>
            {t(`st.sec.${section}`)}
          </h2>
        </div>
        <div className={cls(styles.body)}>
          {section === "about" ? <AboutTab /> : <GeneralTab />}
        </div>
      </section>
    </div>
  );
}
