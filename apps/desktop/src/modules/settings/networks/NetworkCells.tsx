import { useT } from "../../../core/i18n/I18nProvider";
import type { NetworkSource, SourceDetail } from "../../../core/settings-service";
import { Button } from "../../../ui/Button";
import { chainOf } from "../../../ui/brand/chains";
import { Logo } from "../../../ui/brand/Logo";
import { cls } from "../../../ui/cls";
import { Pill } from "../../../ui/Pill";
import { SourceState } from "../SettingsParts";
import table from "../SettingsTable.module.css";

// The cells of a network's row (prototype `netRow`).
const family = (network: string) => (network.startsWith("evm:") ? "evm" : network);

export function NameCell(props: { source: NetworkSource }) {
  const { t } = useT();
  const { source } = props;
  const logo = chainOf(family(source.network)).logo;
  return (
    <span className={cls(table.cell)}>
      {logo ? <Logo name={logo} /> : null}
      <span className={cls(table.stack)}>
        <span className={cls(table.ellipsis)} title={source.name}>
          {source.name}
        </span>
        {source.ownChainId === null ? null : (
          <span className={cls(table.ellipsis, table.muted, table.small)}>
            {t("st.net.own", { id: source.ownChainId })}
          </span>
        )}
      </span>
    </span>
  );
}

export function RpcCell(props: { source: NetworkSource }) {
  const { t } = useT();
  const { source } = props;
  if (source.mode === "custom" && source.rpcUrl !== null) {
    return (
      <span className={cls(table.cell)}>
        <Pill icon="edit">{t("st.net.mode.custom")}</Pill>
        <span className={cls(table.ellipsis, table.mono)} title={source.rpcUrl}>
          {source.rpcUrl}
        </span>
      </span>
    );
  }
  return (
    <span className={cls(table.cell)}>
      <Pill>{t("st.net.mode.default")}</Pill>
      <span className={cls(table.ellipsis, table.muted)}>{t("st.net.default.text")}</span>
    </span>
  );
}

export function KeyCell(props: { source: NetworkSource; onShow: () => void }) {
  const { t } = useT();
  const { source } = props;
  if (!source.keySet) return <span className={cls(table.muted)}>{t("st.net.key.none")}</span>;
  return (
    <span className={cls(table.cell)}>
      <span className={cls(table.mono, table.muted)}>••••••••••</span>
      <Button
        kind="ghost"
        size="sm"
        iconOnly
        icon="eye"
        aria-label={t("st.net.key.show", { name: source.name })}
        onClick={props.onShow}
      />
      <span className={cls(table.ellipsis, table.muted)}>{source.service ?? ""}</span>
    </span>
  );
}

export function StatusCell(props: { detail: SourceDetail | undefined }) {
  const { t } = useT();
  const { detail } = props;
  if (detail === undefined)
    return <SourceState state="unchecked" label={t("st.status.unchecked")} />;
  if (!detail.up) return <SourceState state="fail" label={t("st.status.fail")} />;
  const label =
    detail.replyMs === null ? t("st.status.ok") : t("st.status.okms", { ms: detail.replyMs });
  return <SourceState state="ok" label={label} />;
}
