import { useT } from "../../core/i18n/I18nProvider";
import type { ProfileRow } from "../../core/profiles-service";
import { Button } from "../../ui/Button";
import { cls } from "../../ui/cls";
import { EmptyState } from "../../ui/EmptyState";
import { ErrorState } from "../../ui/ErrorState";
import { Skeleton } from "../../ui/Skeleton";
import styles from "./Profiles.module.css";
import { ProfilesTable } from "./ProfilesTable";
import type { ProfilesLoad } from "./use-profiles";

// The placeholder rows of the reference: nine rows, five lines in the columns of the table.
const SKELETON_ROWS = 9;
const SKELETON_LINES = ["4%", "34%", "14%", "20%", "12%"];

function Loading() {
  return (
    <div className={cls(styles.pad)}>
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

/** «New profile» opens its dialog with P02 (Q55). */
function NewProfile(props: { primary?: boolean }) {
  const { t } = useT();
  return (
    <Button kind={props.primary ? "primary" : "default"} icon="plus">
      {t("pr.action.new")}
    </Button>
  );
}

/** What the card shows below the toolbar: placeholders, the failure, no profiles, an empty group or the table. */
export function ProfilesBody(props: {
  load: ProfilesLoad;
  rows: ProfileRow[];
  groups: ReadonlyMap<string, string>;
  onRetry: () => void;
  selected?: readonly string[] | undefined;
  sort?: { id: string; desc: boolean } | undefined;
}) {
  const { t } = useT();
  const { load } = props;
  if (load.kind === "loading") return <Loading />;
  if (load.kind === "error") {
    const retry = props.onRetry;
    return (
      <div className={cls(styles.pad)}>
        <ErrorState center title={t("pr.error.title")} text={t("pr.error.text")} onRetry={retry} />
      </div>
    );
  }
  if (load.overview.profiles.length === 0) {
    const action = <NewProfile primary />;
    const text = t("pr.empty.text");
    return (
      <div className={cls(styles.pad)}>
        <EmptyState
          center
          icon="profiles"
          title={t("pr.empty.title")}
          text={text}
          action={action}
        />
      </div>
    );
  }
  if (props.rows.length === 0) {
    const title = t("pr.empty.group");
    return (
      <div className={cls(styles.pad)}>
        <EmptyState center icon="folder" title={title} action={<NewProfile />} />
      </div>
    );
  }
  const { rows, groups, selected, sort } = props;
  return <ProfilesTable rows={rows} groups={groups} selected={selected} sort={sort} />;
}
