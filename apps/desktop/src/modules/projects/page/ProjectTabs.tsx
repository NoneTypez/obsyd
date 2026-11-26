import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { Tabs } from "../../../ui/Tabs";
import styles from "./Project.module.css";
import { LIVE_TABS, PROJECT_TABS, type ProjectTab, projectPath } from "./project-route";

/**
 * The four tabs of a project (PJ-02); the route names the open one. Only the checklist has its content (J02): the
 * other tabs are drawn as the reference shows them and choose nothing until J03 (Q55). «Add task» stands at the
 * end of the row while the checklist is not empty and has not failed.
 */
export function ProjectTabs(props: {
  id: string;
  tab: ProjectTab;
  children: ReactNode;
  onAdd?: (() => void) | undefined;
}) {
  const { t } = useT();
  const navigate = useNavigate();
  const tabs = PROJECT_TABS.map((value) => ({
    value,
    label: t(`pj.tab.${value}`),
    content: value === props.tab ? props.children : null,
  }));
  const choose = (value: string) => {
    const next = LIVE_TABS.find((tab) => tab === value);
    if (next) navigate(projectPath(props.id, next));
  };
  return (
    <div className={cls(styles.tabs)}>
      <Tabs
        label={t("pj.tab.checklist")}
        tabs={tabs}
        value={props.tab}
        onValueChange={choose}
        className={styles.root}
        panelClassName={styles.panel}
      />
      {props.onAdd ? (
        <span className={cls(styles.tabAction)}>
          <Button icon="plus" onClick={props.onAdd}>
            {t("pj.check.add")}
          </Button>
        </span>
      ) : null}
    </div>
  );
}
