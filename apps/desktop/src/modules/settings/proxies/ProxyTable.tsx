import { useT } from "../../../core/i18n/I18nProvider";
import type { ProxyRow } from "../../../core/proxies-service";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import { DropdownMenu, type MenuEntry } from "../../../ui/Menu";
import { SourceState } from "../SettingsParts";
import table from "../SettingsTable.module.css";
import styles from "./Proxies.module.css";

export interface ProxyActions {
  onEdit: (row: ProxyRow) => void;
  onCheck: (row: ProxyRow) => void;
  onDelete: (row: ProxyRow) => void;
}

function Status(props: { row: ProxyRow }) {
  const { t } = useT();
  const { state, replyMs } = props.row;
  if (state === "ok")
    return <SourceState state="ok" label={t("st.status.okms", { ms: replyMs ?? 0 })} />;
  if (state === "fail") return <SourceState state="fail" label={t("st.status.fail")} />;
  return <SourceState state="unchecked" label={t("st.status.unchecked")} />;
}

function Row(props: { row: ProxyRow; actions: ProxyActions; menuOpen: boolean }) {
  const { t, plural } = useT();
  const { row, actions } = props;
  const items: MenuEntry[] = [
    { label: t("st.px.menu.edit"), icon: "edit", onSelect: () => actions.onEdit(row) },
    { label: t("st.px.menu.check"), icon: "refresh", onSelect: () => actions.onCheck(row) },
    "separator",
    {
      label: t("st.px.menu.delete"),
      icon: "trash",
      danger: true,
      onSelect: () => actions.onDelete(row),
    },
  ];
  return (
    <tr>
      <td className={cls(table.mono)}>{row.scheme}</td>
      <td className={cls(table.mono)}>
        <span className={cls(table.ellipsis)} title={row.host}>
          {row.host}
        </span>
      </td>
      <td className={cls(table.mono)}>{row.port}</td>
      <td>
        <Status row={row} />
      </td>
      <td className={cls(row.profiles === 0 && table.muted)}>
        <span className={cls(table.ellipsis)}>
          {row.profiles ? plural("st.px.profiles", row.profiles) : t("st.px.unused")}
        </span>
      </td>
      <td className={cls(table.right)}>
        <DropdownMenu
          items={items}
          defaultOpen={props.menuOpen}
          trigger={
            <Button
              kind="ghost"
              size="sm"
              iconOnly
              icon="more"
              aria-label={t("common.button.more")}
            />
          }
        />
      </td>
    </tr>
  );
}

/** The proxies (ST-05): scheme, host, port, the last check, the profiles that use it and the row's menu. */
export function ProxyTable(props: {
  rows: ProxyRow[];
  actions: ProxyActions;
  menuOpen: string | null;
}) {
  const { t } = useT();
  return (
    <table className={cls(table.table)} aria-label={t("st.sec.proxies")}>
      <colgroup>
        {[styles.scheme, styles.host, styles.port, styles.stat, styles.used, styles.act].map(
          (c) => (
            <col key={c} className={cls(c)} />
          ),
        )}
      </colgroup>
      <thead>
        <tr>
          {["scheme", "host", "port", "status", "used"].map((col) => (
            <th key={col} scope="col">
              {t(`st.px.col.${col}`)}
            </th>
          ))}
          <th scope="col" />
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row) => (
          <Row
            key={row.id}
            row={row}
            actions={props.actions}
            menuOpen={props.menuOpen === row.id}
          />
        ))}
      </tbody>
    </table>
  );
}
