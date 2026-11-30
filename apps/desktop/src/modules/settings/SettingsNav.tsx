import { useNavigate } from "react-router";
import { useT } from "../../core/i18n/I18nProvider";
import { cls } from "../../ui/cls";
import { Icon } from "../../ui/Icon";
import styles from "./Settings.module.css";
import { LIVE_SECTIONS, SECTIONS, type SectionId, sectionPath } from "./sections";

/**
 * The panel of the settings' sections (prototype `.st__nav`). A live section opens its tab; the others are drawn
 * as the reference shows them, without an action until their task (Q55).
 */
export function SettingsNav(props: { current: SectionId }) {
  const { t } = useT();
  const navigate = useNavigate();
  return (
    <aside className={cls(styles.card, styles.nav)}>
      <nav className={cls(styles.list)} aria-label={t("st.nav.label")}>
        {SECTIONS.map((section) => {
          const current = section.id === props.current;
          const live = LIVE_SECTIONS.includes(section.id);
          return (
            <div key={section.id} className={cls(styles.item, current && styles.current)}>
              <button
                type="button"
                className={cls(styles.itemButton)}
                aria-current={current ? "true" : undefined}
                onClick={live && !current ? () => navigate(sectionPath(section.id)) : undefined}
              >
                <span className={cls(styles.cell)}>
                  <Icon name={section.icon} size="sm" />
                  <span className={cls(styles.ellipsis)}>{t(`st.sec.${section.id}`)}</span>
                </span>
              </button>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
