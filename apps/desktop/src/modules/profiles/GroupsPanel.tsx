import { formatNumber } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import type { ProfilesOverview } from "../../core/profiles-service";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import styles from "./Profiles.module.css";
import type { GroupFilter } from "./profiles-view";

interface Entry {
  id: GroupFilter;
  name: string;
  count: number;
}

/** The counts of the panel; before the list is read, the groups are not known yet and every count is zero. */
function entries(overview: ProfilesOverview | undefined, all: string, none: string): Entry[] {
  const groups = overview?.groups ?? [];
  return [
    { id: "all", name: all, count: overview?.total ?? 0 },
    ...groups.map((g) => ({ id: g.id, name: g.name, count: g.count })),
    { id: "none", name: none, count: overview?.ungrouped ?? 0 },
  ];
}

/**
 * The group panel (PR-01): every profile, each group and the profiles without a group, with their counts. A group
 * filters the list. «New group» and the actions of the current group are drawn as the reference shows them; their
 * dialogs come with P02 (Q55).
 */
export function GroupsPanel(props: {
  overview: ProfilesOverview | undefined;
  current: GroupFilter;
  onChoose: (group: GroupFilter) => void;
}) {
  const { t, lang } = useT();
  const title = t("pr.groups.title");
  return (
    <aside className={cls(styles.card, styles.groups)}>
      <div className={cls(styles.ghead)}>
        <h2 className={cls(styles.title)}>{title}</h2>
        <Button kind="ghost" size="sm" iconOnly icon="plus" aria-label={t("pr.action.newGroup")} />
      </div>
      <nav className={cls(styles.list)} aria-label={title}>
        {entries(props.overview, t("pr.groups.all"), t("pr.groups.none")).map((entry) => {
          const current = entry.id === props.current;
          const own = current && entry.id !== "all" && entry.id !== "none";
          return (
            <div key={entry.id} className={cls(styles.group, current && styles.current)}>
              <button
                type="button"
                className={cls(styles.groupButton)}
                aria-current={current ? "true" : undefined}
                onClick={() => props.onChoose(entry.id)}
              >
                <span className={cls(styles.ellipsis)}>{entry.name}</span>
                <span className={cls(styles.muted)}>{formatNumber(lang, entry.count)}</span>
              </button>
              {own ? (
                <Button
                  kind="ghost"
                  size="sm"
                  iconOnly
                  icon="more"
                  aria-label={t("pr.groups.menu")}
                />
              ) : null}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
