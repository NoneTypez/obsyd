import { useT } from "../../../core/i18n/I18nProvider";
import type { NetworkSource, SourceDetail } from "../../../core/settings-service";
import { Button } from "../../../ui/Button";
import { cls } from "../../../ui/cls";
import table from "../SettingsTable.module.css";
import { KeyCell, NameCell, RpcCell, StatusCell } from "./NetworkCells";
import styles from "./Networks.module.css";

export interface RowActions {
  onCheck: (source: NetworkSource) => void;
  onEdit: (source: NetworkSource) => void;
  onShowKey: (source: NetworkSource) => void;
}

/** The networks and their sources (ST-02): network, RPC, service key, state, «Check» and «Edit». */
export function NetworkTable(props: {
  sources: NetworkSource[];
  details: SourceDetail[];
  actions: RowActions;
}) {
  const { t } = useT();
  const { actions } = props;
  return (
    <table className={cls(table.table)} aria-label={t("st.sec.networks")}>
      <colgroup>
        <col className={cls(styles.net)} />
        <col className={cls(styles.rpc)} />
        <col className={cls(styles.key)} />
        <col className={cls(styles.stat)} />
        <col className={cls(styles.act)} />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">{t("st.net.col.net")}</th>
          <th scope="col">{t("st.net.col.rpc")}</th>
          <th scope="col">{t("st.net.col.key")}</th>
          <th scope="col">{t("st.net.col.status")}</th>
          <th scope="col" />
        </tr>
      </thead>
      <tbody>
        {props.sources.map((source) => (
          <tr key={source.network}>
            <td>
              <NameCell source={source} />
            </td>
            <td>
              <RpcCell source={source} />
            </td>
            <td>
              <KeyCell source={source} onShow={() => actions.onShowKey(source)} />
            </td>
            <td>
              <StatusCell detail={props.details.find((d) => d.network === source.network)} />
            </td>
            <td>
              <span className={cls(table.actions)}>
                <Button
                  kind="ghost"
                  size="sm"
                  iconOnly
                  icon="refresh"
                  aria-label={t("st.net.check.aria", { name: source.name })}
                  onClick={() => actions.onCheck(source)}
                />
                <Button
                  kind="ghost"
                  size="sm"
                  iconOnly
                  icon="edit"
                  aria-label={t("st.net.edit.aria", { name: source.name })}
                  onClick={() => actions.onEdit(source)}
                />
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
