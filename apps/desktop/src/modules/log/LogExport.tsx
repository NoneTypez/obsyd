import { useRef, useState } from "react";
import type { ExportSet } from "../../core/bindings";
import { useT } from "../../core/i18n/I18nProvider";
import type { ExportPreset } from "../../core/stub/export-presets";
import { Button } from "../../ui/Button";
import { ExportDialog } from "../../ui/export/ExportDialog";

/**
 * «Export CSV» of the journal (LG-04, L02): the one export dialog of C08 with the set of the open tab ticked — the
 * run log or the audit log —, the last seven days first. A reference state opens it at its step as a still shot.
 * The focus goes back to the button when the dialog closes.
 */
export function LogExport(props: { set: ExportSet; preset: ExportPreset | undefined }) {
  const { t } = useT();
  const { preset } = props;
  const [open, setOpen] = useState(preset !== undefined);
  const opener = useRef<HTMLElement | null>(null);
  const start = preset?.start ?? { sets: [props.set], focus: props.set };
  return (
    <>
      <Button
        icon="download"
        onClick={(event) => {
          opener.current = event.currentTarget;
          setOpen(true);
        }}
      >
        {t("lg.export")}
      </Button>
      {open ? (
        <ExportDialog
          key={start.sets.join(",")}
          open
          onOpenChange={setOpen}
          returnFocus={() => opener.current}
          start={start}
          {...(preset ? { submitOnOpen: preset.submit, autoFocus: false } : {})}
        />
      ) : null}
    </>
  );
}
