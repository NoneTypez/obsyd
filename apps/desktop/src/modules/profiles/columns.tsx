import { useMemo } from "react";
import { useNavigate } from "react-router";
import { formatNumber, formatUsdRaw } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { usdSortKey } from "../../core/money";
import type { ProfileRow } from "../../core/profiles-service";
import { cls } from "../../ui/cls";
import { Meter } from "../../ui/Meter";
import type { TableColumn } from "../../ui/table/types";
import styles from "./Profiles.module.css";
import { ProxyStatus, Wallets } from "./parts";
import { initials, progressKey } from "./profiles-view";

/** The avatar and the name; it opens the page of the profile (P03). */
function NameCell(props: { id: string; name: string }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className={cls(styles.rowlink)}
      onClick={() => navigate(`/profiles/${encodeURIComponent(props.id)}`)}
    >
      <span className={cls(styles.avatar)} aria-hidden="true">
        {initials(props.name)}
      </span>
      <span className={cls(styles.ellipsis)}>{props.name}</span>
    </button>
  );
}

function Tasks(props: { row: ProfileRow }) {
  const { t, plural, lang } = useT();
  const { done, total } = props.row.tasks;
  if (!total) return <span className={cls(styles.muted)}>{t("pr.tasks.none")}</span>;
  const text = plural("pr.tasks", total, { done: formatNumber(lang, done) });
  return (
    <span className={cls(styles.tasks)}>
      <span className={cls(styles.muted)}>{text}</span>
      <Meter value={(done / total) * 100} label={text} stop={false} />
    </span>
  );
}

/** The columns of the profiles table (PR-01): name, group, wallets, proxy, tasks, value. */
/** What the widest row of the list needs, so the drawn window of rows sizes the columns as the whole list would. */
export interface ColumnRoom {
  /** The most networks of one profile. */
  slots: number;
  /** The largest value of the list as the screen writes it. */
  value: string;
}

/** A value, with room kept for the widest one of the list (an invisible copy that is not text of the page). */
function Value(props: { text: string; room: string }) {
  return (
    <span className={cls(styles.room)} data-room={props.room}>
      {props.text}
    </span>
  );
}

export function useProfileColumns(
  groups: ReadonlyMap<string, string>,
  room: ColumnRoom,
): TableColumn<ProfileRow>[] {
  const { t, lang } = useT();
  return useMemo(() => {
    const groupName = (row: ProfileRow) =>
      (row.groupId === null ? undefined : groups.get(row.groupId)) ?? t("pr.groups.none");
    return [
      {
        id: "name",
        header: t("pr.col.profile"),
        cell: (row) => <NameCell id={row.id} name={row.name} />,
        sort: { kind: "text", value: (row) => row.name },
        grow: true,
      },
      {
        id: "group",
        header: t("pr.col.group"),
        cell: (row) => <span className={cls(styles.muted)}>{groupName(row)}</span>,
        title: groupName,
      },
      {
        id: "wallets",
        header: t("pr.col.wallets"),
        cell: (row) => <Wallets chains={row.chains} slots={room.slots} />,
      },
      { id: "proxy", header: t("pr.col.proxy"), cell: (row) => <ProxyStatus state={row.proxy} /> },
      {
        id: "progress",
        header: t("pr.col.progress"),
        cell: (row) => <Tasks row={row} />,
        sort: { kind: "number", value: progressKey },
      },
      {
        id: "value",
        header: t("pr.col.value"),
        cell: (row) => {
          const text = row.usd ? formatUsdRaw(lang, row.usd.raw, row.usd.decimals) : t("lg.none");
          return <Value text={text} room={room.value} />;
        },
        sort: { kind: "bigint", value: (row) => usdSortKey(row.usd) },
        align: "end",
      },
    ];
  }, [t, lang, groups, room]);
}
