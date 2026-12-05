import { useId } from "react";
import type { SetInfo } from "../../../core/bindings";
import { useT } from "../../../core/i18n/I18nProvider";
import { useService } from "../../../core/services";
import { cls } from "../../../ui/cls";
import { ExportButton, useExportStill } from "../../../ui/export/ExportButton";
import { SettingRow } from "../SettingRow";
import settings from "../Settings.module.css";
import { SettingsCard } from "../SettingsCard";
import { Lead, SettingsError, SettingsSkeleton } from "../SettingsParts";
import { useSettingsRead } from "../use-settings-read";
import styles from "./Data.module.css";
import { DataTable } from "./DataTable";
import { CHOOSE, dataRows, everything } from "./data-view";

/** The reference states that stand on «Export everything»; every other one opens from «Choose data…». */
const ALL_STATES = ["data-export-all", "data-export-done"];

function ExportRow(props: { infos: SetInfo[] }) {
  const { t } = useT();
  const still = useExportStill("settings");
  const onAll = ALL_STATES.includes(useService("dev")?.overlay ?? "");
  return (
    <div className={cls(settings.rows)}>
      <SettingRow label={t("st.data.export.label")} hint={t("st.data.export.hint")}>
        <span className={cls(styles.actions)}>
          <ExportButton
            label={t("st.data.choose")}
            start={CHOOSE}
            still={onAll ? undefined : still}
          />
          <ExportButton
            kind="primary"
            label={t("st.data.all")}
            start={everything(props.infos)}
            still={onAll ? still : undefined}
          />
        </span>
      </SettingRow>
    </div>
  );
}

function Sets(props: { infos: SetInfo[] }) {
  const { t } = useT();
  const id = useId();
  return (
    <section className={cls(settings.sec)} aria-labelledby={id}>
      <h3 id={id} className={cls(settings.secTitle)}>
        {t("st.data.sets")}
      </h3>
      <DataTable rows={dataRows(props.infos)} labelledBy={id} />
    </section>
  );
}

/**
 * «Data» (ST-10, O02, ADR 0108): everything the app holds can leave as open CSV. «Choose data…» opens the export
 * dialog (C08) with nothing ticked, «Export everything» with every set; the table lists the sets of the core
 * (`export_sets`) with their rows and secret columns.
 */
export function DataTab(props: { title: string }) {
  const { t } = useT();
  const service = useService("export");
  const { state, reload } = useSettingsRead(service ? () => service.sets() : undefined);
  return (
    <SettingsCard title={props.title}>
      {state.kind === "loading" ? <SettingsSkeleton /> : null}
      {state.kind === "error" ? <SettingsError onRetry={reload} /> : null}
      {state.kind === "ready" ? (
        <>
          <Lead text={t("st.data.lead")} />
          <ExportRow infos={state.value} />
          <Sets infos={state.value} />
        </>
      ) : null}
    </SettingsCard>
  );
}
