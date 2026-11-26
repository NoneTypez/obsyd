import type { ReactNode } from "react";
import { useNavigate } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import { cls } from "../../../ui/cls";
import { Tabs } from "../../../ui/Tabs";
import styles from "./Project.module.css";
import { PROJECT_TABS, type ProjectTab, projectPath, tabOf } from "./project-route";

/**
 * The four tabs of a project (PJ-02, J02, J03); the route names the open one. The end of the row holds the tools
 * of the open tab (`tools`: «Add task», or the progress filter and «Mark done manually»).
 */
export function ProjectTabs(props: {
  id: string;
  tab: ProjectTab;
  children: ReactNode;
  tools?: ReactNode;
}) {
  const { t } = useT();
  const navigate = useNavigate();
  const tabs = PROJECT_TABS.map((value) => ({
    value,
    label: t(`pj.tab.${value}`),
    content: value === props.tab ? props.children : null,
  }));
  const choose = (value: string) => navigate(projectPath(props.id, tabOf(value)));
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
      {props.tools ? <span className={cls(styles.tabAction)}>{props.tools}</span> : null}
    </div>
  );
}
