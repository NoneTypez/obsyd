import { useMemo, useState } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { PageActions } from "../../ui/PageHead";
import { useReadyHold } from "../../ui/ReadySignal";
import { SearchField } from "../../ui/SearchField";
import { GroupsPanel } from "./GroupsPanel";
import styles from "./Profiles.module.css";
import { ProfilesBody } from "./ProfilesBody";
import { filterProfiles, type GroupFilter } from "./profiles-view";
import { useProfiles } from "./use-profiles";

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
 * value; search and sorting. While the sources are silent the shell shows the offline banner above.
 */
export function ProfilesPage() {
  const { t } = useT();
  const service = useService("profiles");
  const dev = useService("dev");
  const preset = dev?.profiles;
  const { load, retry } = useProfiles(service);
  const [group, setGroup] = useState<GroupFilter>(preset?.group ?? "all");
  const [query, setQuery] = useState("");
  const overview = load.kind === "ready" ? load.overview : undefined;
  const rows = useMemo(
    () => (overview ? filterProfiles(overview.profiles, { group, query }) : []),
    [overview, group, query],
  );
  const names = useMemo(
    () => new Map((overview?.groups ?? []).map((g) => [g.id, g.name] as const)),
    [overview],
  );
  // The tools wait for the list; the reference loading state never gets one, so it is shown as it is.
  useReadyHold(load.kind === "loading" && service !== undefined && dev?.state !== "loading");

  return (
    <>
      <PageActions>
        <Button kind="primary" icon="plus">
          {t("pr.action.new")}
        </Button>
      </PageActions>
      <div className={cls(styles.layout)}>
        <GroupsPanel overview={overview} current={group} onChoose={setGroup} />
        <section className={cls(styles.card)}>
          <Toolbar query={query} onQuery={setQuery} />
          <ProfilesBody
            load={load}
            rows={rows}
            groups={names}
            onRetry={retry}
            selected={preset?.selected}
            sort={preset?.sort}
          />
        </section>
      </div>
    </>
  );
}
