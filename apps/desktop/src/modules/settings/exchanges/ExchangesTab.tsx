import { useNavigate } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import { Button } from "../../../ui/Button";
import { LogoStack } from "../../../ui/brand/ChainStack";
import { Logo, Monogram } from "../../../ui/brand/Logo";
import { cls } from "../../../ui/cls";
import { SettingRow } from "../SettingRow";
import styles from "../Settings.module.css";
import { SettingsCard } from "../SettingsCard";
import { SettingsError, SettingsSkeleton } from "../SettingsParts";
import { useSettingsRead } from "../use-settings-read";
import own from "./Exchanges.module.css";
import { type ExchangesSummary, exchangesSummary } from "./exchanges-summary";

function Connections(props: { summary: ExchangesSummary }) {
  const { t } = useT();
  const navigate = useNavigate();
  const { connected, total } = props.summary;
  return (
    <SettingRow label={t("st.ex.label")} hint={t("st.ex.lead")}>
      <span className={cls(own.actions)}>
        <LogoStack slots={connected.length}>
          {connected.map((mark) =>
            mark.logo ? (
              <Logo key={mark.id} name={mark.logo} />
            ) : (
              <Monogram key={mark.id} text={mark.name} />
            ),
          )}
        </LogoStack>
        <span className={cls(styles.muted)}>
          {t("st.ex.count", { n: connected.length, total })}
        </span>
        <Button icon="exchanges" onClick={() => navigate("/exchanges")}>
          {t("st.ex.open")}
        </Button>
      </span>
    </SettingRow>
  );
}

/**
 * «Exchanges» (ST-04, S03): the connected exchanges and a way to the exchanges section, where their keys are
 * connected, changed and removed; this tab does none of it (`st.ex.lead`).
 */
export function ExchangesTab(props: { title: string }) {
  const service = useService("exchanges");
  const { state, reload } = useSettingsRead(service ? () => service.list() : undefined);
  return (
    <SettingsCard title={props.title}>
      {state.kind === "loading" ? <SettingsSkeleton /> : null}
      {state.kind === "error" ? <SettingsError onRetry={reload} /> : null}
      {state.kind === "ready" ? (
        <div className={cls(styles.rows)}>
          <Connections summary={exchangesSummary(state.value)} />
        </div>
      ) : null}
    </SettingsCard>
  );
}
