import { useRef, useState } from "react";
import { useT } from "../../core/i18n/I18nProvider";
import { useService } from "../../core/services";
import { Button } from "../Button";
import { ExportDialog } from "./ExportDialog";
import type { ExportScope, ExportStart } from "./export-state";

/** A reference state of the stub core: the dialog stands open at its step as a still shot. */
export interface ExportStill {
  start: ExportStart;
  scope?: ExportScope | undefined;
  submit: boolean;
}

export interface ExportButtonProps {
  /** The sets ticked on open: the set of the table the button stands over, or none or all (Settings, Data). */
  start: ExportStart;
  /** The rows selected in that table, when it holds a selection. */
  scope?: ExportScope | undefined;
  /** The button's text: «Export CSV» (`ex2.btn`) when none is given. */
  label?: string;
  kind?: "default" | "primary";
  still?: ExportStill | undefined;
}

/**
 * «Export CSV» of a page (O02, ADR 0108): the one export dialog of C08 with the button's set ticked. The focus goes
 * back to the button when the dialog closes; a reference state opens it at its step without a click.
 */
export function ExportButton(props: ExportButtonProps) {
  const { t } = useT();
  // The reference state holds until the dialog first closes; every later click opens the table's own set.
  const [still, setStill] = useState(props.still);
  const [open, setOpen] = useState(still !== undefined);
  const opener = useRef<HTMLElement | null>(null);
  const start = still?.start ?? props.start;
  const scope = still ? still.scope : props.scope;
  const change = (next: boolean) => {
    setOpen(next);
    if (!next) setStill(undefined);
  };
  return (
    <>
      <Button
        icon="download"
        {...(props.kind ? { kind: props.kind } : {})}
        onClick={(event) => {
          opener.current = event.currentTarget;
          setOpen(true);
        }}
      >
        {props.label ?? t("ex2.btn")}
      </Button>
      {open ? (
        <ExportDialog
          key={start.sets.join(",")}
          open
          onOpenChange={change}
          returnFocus={() => opener.current}
          start={start}
          {...(scope ? { scope } : {})}
          {...(still ? { submitOnOpen: still.submit, autoFocus: false } : {})}
        />
      ) : null}
    </>
  );
}

/** The still dialog of a reference state, for the page of its own screen only (the stub core; none in a build). */
export function useExportStill(screen: string): ExportStill | undefined {
  const dev = useService("dev");
  return dev?.screen === screen ? dev.exporting : undefined;
}
