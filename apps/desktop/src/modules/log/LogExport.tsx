import type { ExportSet } from "../../core/bindings";
import { useT } from "../../core/i18n/I18nProvider";
import type { ExportPreset } from "../../core/stub/export-presets";
import { ExportButton } from "../../ui/export/ExportButton";

/**
 * «Export CSV» of the journal (LG-04, L02): the one export dialog of C08 with the set of the open tab ticked — the
 * run log or the audit log —, the last seven days first. A reference state opens it at its step as a still shot.
 */
export function LogExport(props: { set: ExportSet; preset: ExportPreset | undefined }) {
  const { t } = useT();
  return (
    <ExportButton
      label={t("lg.export")}
      start={{ sets: [props.set], focus: props.set }}
      still={props.preset}
    />
  );
}
