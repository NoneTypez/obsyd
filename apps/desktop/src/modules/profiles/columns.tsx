import { useMemo } from "react";
import { formatNumber, formatUsdRaw } from "../../core/format";
import { useT } from "../../core/i18n/I18nProvider";
import { usdSortKey } from "../../core/money";
import type { ProfileRow, ProxyState } from "../../core/profiles-service";
import { chainOf } from "../../ui/brand/chains";
import { Logo } from "../../ui/brand/Logo";
import { cls } from "../../ui/cls";
import { Meter } from "../../ui/Meter";
import type { TableColumn } from "../../ui/table/types";
import styles from "./Profiles.module.css";
import { initials, progressKey } from "./profiles-view";

/** The avatar and the name; the profile card opens from here with P03 (Q55). */
function NameCell(props: { name: string }) {
  return (
    <button type="button" className={cls(styles.rowlink)}>
      <span className={cls(styles.avatar)} aria-hidden="true">
        {initials(props.name)}
      </span>
      <span className={cls(styles.ellipsis)}>{props.name}</span>
    </button>
  );
}

/** The logos of the networks of its wallets, overlapping as the reference draws them. */
function Wallets(props: { chains: string[] }) {
  return (
    <span className={cls(styles.stack)}>
      {props.chains.map((key) => {
        const chain = chainOf(key);
        return chain.logo ? <Logo key={key} name={chain.logo} label={chain.label} /> : null;
      })}
    </span>
  );
}

function ProxyStatus(props: { state: ProxyState }) {
  const { t } = useT();
  return (
    <span className={cls(styles.status, styles[props.state])}>
      {props.state === "none" ? null : <span className={cls(styles.dot)} />}
      {t(`pr.proxy.${props.state}`)}
    </span>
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
      <Meter value={(done / total) * 100} label={text} />
    </span>
  );
}

/** The columns of the profiles table (PR-01): name, group, wallets, proxy, tasks, value. */
export function useProfileColumns(groups: ReadonlyMap<string, string>): TableColumn<ProfileRow>[] {
  const { t, lang } = useT();
  return useMemo(() => {
    const groupName = (row: ProfileRow) =>
      (row.groupId === null ? undefined : groups.get(row.groupId)) ?? t("pr.groups.none");
    return [
      {
        id: "name",
        header: t("pr.col.profile"),
        cell: (row) => <NameCell name={row.name} />,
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
        cell: (row) => <Wallets chains={row.chains} />,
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
        cell: (row) => (row.usd ? formatUsdRaw(lang, row.usd.raw, row.usd.decimals) : t("lg.none")),
        sort: { kind: "bigint", value: (row) => usdSortKey(row.usd) },
        align: "end",
      },
    ];
  }, [t, lang, groups]);
}
