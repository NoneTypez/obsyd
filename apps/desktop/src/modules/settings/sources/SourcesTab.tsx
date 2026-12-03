import { formatTime } from "../../../core/format";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { SettingsCard } from "../SettingsCard";
import { Lead, SettingsError, SettingsSkeleton } from "../SettingsParts";
import { useSettingsRead } from "../use-settings-read";
import { SourceTable } from "./SourceTable";

/**
 * «Data sources» (ST-03, S02): every source of the indicator with its state, reply, last answer and requests of the
 * minute against its budget; «Check all» asks every source again. Without any network, a banner says since when.
 */
export function SourcesTab(props: { title: string }) {
  const { t, lang } = useT();
  const settings = useService("settings");
  const net = useService("net");
  const { state, reload } = useSettingsRead(settings?.details);
  const checkAll = async () => {
    await net?.check().catch(() => undefined);
    reload();
  };
  const tools =
    state.kind === "ready" ? (
      <Button icon="refresh" onClick={() => void checkAll()}>
        {t("st.src.checkAll")}
      </Button>
    ) : null;
  const details = state.kind === "ready" ? state.value : undefined;
  const offline = details?.connection === "off";
  return (
    <SettingsCard title={props.title} tools={tools}>
      {state.kind === "loading" ? <SettingsSkeleton /> : null}
      {state.kind === "error" ? <SettingsError onRetry={reload} /> : null}
      {details ? (
        <>
          <Lead text={t("st.src.lead")} />
          {offline ? (
            <Banner icon="wifi">
              {`${t("shell.net.popover.offline")} ${details.lastOk ? t("st.src.last", { time: formatTime(lang, details.lastOk) }) : ""}`.trim()}
            </Banner>
          ) : null}
          <SourceTable details={details} />
        </>
      ) : null}
    </SettingsCard>
  );
}
