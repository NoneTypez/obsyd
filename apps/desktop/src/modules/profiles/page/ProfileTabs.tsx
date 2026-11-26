import type { ReactElement } from "react";
import { useNavigate } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import type { ProfilePage } from "../../../core/profiles-service";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { ErrorState } from "../../../ui/ErrorState";
import { Skeleton } from "../../../ui/Skeleton";
import { Tabs } from "../../../ui/Tabs";
import { AccountsTab } from "./AccountsTab";
import { useShowDialog } from "./dialogs/page-dialogs";
import { NotesTab } from "./NotesTab";
import { OverviewTab } from "./OverviewTab";
import styles from "./Profile.module.css";
import { ProjectsTab } from "./ProjectsTab";
import { ProxyTab } from "./ProxyTab";
import { PROFILE_TABS, type ProfileTab, profilePath } from "./profile-route";
import type { PageLoad } from "./use-profile-page";

// The placeholder rows of the reference: six rows, five lines.
const SKELETON_ROWS = 6;
const SKELETON_LINES = ["4%", "34%", "14%", "20%", "12%"];

function Loading() {
  return (
    <div>
      {Array.from({ length: SKELETON_ROWS }, (_, row) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholder rows
        <div key={row} className={cls(styles.skelrow)}>
          {SKELETON_LINES.map((width) => (
            <Skeleton key={width} width={width} />
          ))}
        </div>
      ))}
    </div>
  );
}

function panelOf(tab: ProfileTab, page: ProfilePage, save: (notes: string) => Promise<unknown>) {
  const panels: Record<ProfileTab, () => ReactElement> = {
    overview: () => <OverviewTab page={page} />,
    accounts: () => <AccountsTab page={page} />,
    proxy: () => <ProxyTab page={page} />,
    projects: () => <ProjectsTab page={page} />,
    notes: () => <NotesTab notes={page.notes} save={save} />,
  };
  return panels[tab]();
}

/** The five tabs of a profile (PR-02); the route names the open one and choosing a tab changes the route. */
export function ProfileTabs(props: {
  id: string;
  tab: ProfileTab;
  load: PageLoad;
  onRetry: () => void;
  save: (notes: string) => Promise<unknown>;
}) {
  const { t } = useT();
  const navigate = useNavigate();
  const show = useShowDialog();
  const { load } = props;
  const body =
    load.kind === "loading" ? (
      <Loading />
    ) : load.kind === "error" ? (
      <ErrorState
        center
        title={t("pr.error.title")}
        text={t("pr.error.text")}
        onRetry={props.onRetry}
      />
    ) : (
      panelOf(props.tab, load.page, props.save)
    );
  const tabs = PROFILE_TABS.map((value) => ({
    value,
    label: t(`pr.tab.${value}`),
    content: value === props.tab ? <div className={cls(styles.body)}>{body}</div> : null,
  }));
  const choose = (value: string) => {
    const next = PROFILE_TABS.find((tab) => tab === value);
    if (next) navigate(profilePath(props.id, next));
  };
  const addAccount =
    load.kind === "ready" && props.tab === "accounts" && load.page.accounts.length > 0;
  return (
    <div className={cls(styles.tabs)}>
      <Tabs
        label={t("pr.tab.overview")}
        tabs={tabs}
        value={props.tab}
        onValueChange={choose}
        className={styles.root}
        panelClassName={styles.panel}
      />
      {addAccount ? (
        <span className={cls(styles.tabAction)}>
          <Button icon="plus" onClick={() => show({ kind: "account-add" })}>
            {t("pr.acc.add")}
          </Button>
        </span>
      ) : null}
    </div>
  );
}
