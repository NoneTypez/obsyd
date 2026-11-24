import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { PageActions } from "../../ui/PageHead";
import { useReadyHold } from "../../ui/ReadySignal";
import { SearchField } from "../../ui/SearchField";
import { ProfileDialogs } from "./dialogs/ProfileDialogs";
import { GroupsPanel } from "./GroupsPanel";
import styles from "./Profiles.module.css";
import { ProfilesBody } from "./ProfilesBody";
import { useProfilesScreen } from "./use-profiles-screen";

/** Search and the export (P06, drawn as the reference shows it: Q55). */
function Toolbar(props: { query: string; onQuery: (query: string) => void }) {
  const { t } = useT();
  return (
    <div className={cls(styles.toolbar)}>
      <SearchField label={t("pr.search")} value={props.query} onChange={props.onQuery} />
      <span className={cls(styles.spacer)} />
      <Button kind="ghost" size="sm" iconOnly icon="download" aria-label={t("wl.action.export")} />
    </div>
  );
}

/**
 * The profiles screen (PR-01, P01): the group panel and every profile with its group, wallets, proxy, tasks and
 * value; search and sorting. P02 adds the dialogs: a new profile, a new, renamed or deleted group, moving and
 * deleting the selected profiles. While the sources are silent the shell shows the offline banner above.
 */
export function ProfilesPage() {
  const { t } = useT();
  const screen = useProfilesScreen();
  const { load, service, dev, preset, dialogs } = screen;
  const newProfile = () => dialogs.show({ kind: "profile-new" });
  // The tools wait for the list; the reference loading state never gets one, so it is shown as it is.
  useReadyHold(load.kind === "loading" && service !== undefined && dev?.state !== "loading");

  return (
    <>
      <PageActions>
        <Button kind="primary" icon="plus" onClick={newProfile}>
          {t("pr.action.new")}
        </Button>
      </PageActions>
      <div className={cls(styles.layout)}>
        <GroupsPanel
          overview={screen.groups}
          current={screen.group}
          onChoose={screen.setGroup}
          onNewGroup={() => dialogs.show({ kind: "group-new" })}
          onRename={(groupId) => dialogs.show({ kind: "group-rename", groupId })}
          onDelete={(groupId) => dialogs.show({ kind: "group-delete", groupId })}
          menuOpen={preset?.overlay === "group-menu"}
        />
        <section className={cls(styles.card)}>
          <Toolbar query={screen.query} onQuery={screen.setQuery} />
          <ProfilesBody
            load={load}
            rows={screen.rows}
            groups={screen.names}
            onRetry={screen.retry}
            onNew={newProfile}
            selection={screen.selection}
            handlers={screen.handlers}
            selected={preset?.selected}
            sort={preset?.sort}
          />
        </section>
      </div>
      <ProfileDialogs
        open={dialogs.open}
        service={service}
        groups={screen.groups}
        rows={load.kind === "ready" ? load.rows : []}
        onClose={dialogs.close}
        onDone={screen.changed}
      />
    </>
  );
}
