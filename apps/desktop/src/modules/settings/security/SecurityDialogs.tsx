import { ExportDialog } from "./ExportDialog";
import { KeyDialog } from "./KeyDialog";
import { PasswordDialog } from "./PasswordDialog";
import { RestoreDialog } from "./RestoreDialog";
import type { useBackup } from "./use-backup";
import type { useSecurityTab } from "./use-security-tab";

interface Props {
  tab: ReturnType<typeof useSecurityTab>;
  backup: ReturnType<typeof useBackup>;
}

/** The one dialog that stands open over the security tab (ST-07, ST-08). */
export function SecurityDialogs({ tab, backup }: Props) {
  const { open, vault, setOpen, fromPreset } = tab;
  if (open === null || vault === undefined) return null;
  const close = () => setOpen(null);
  const autoFocus = !fromPreset;
  switch (open.kind) {
    case "password":
      return (
        <PasswordDialog
          vault={vault}
          typed={open.typed}
          wrong={open.wrong}
          autoFocus={autoFocus}
          onClose={close}
        />
      );
    case "key":
      return (
        <KeyDialog
          vault={vault}
          typed={open.typed.current}
          wrong={open.wrong}
          issued={open.key}
          autoFocus={autoFocus}
          onClose={close}
        />
      );
    case "export":
      return (
        <ExportDialog
          vault={vault}
          name={backup.name}
          typed={open.typed}
          failed={open.failed}
          autoFocus={autoFocus}
          onSaved={backup.exported}
          onClose={close}
        />
      );
    case "restore":
      return (
        <RestoreDialog
          vault={vault}
          file={open.file}
          typed={open.typed}
          wrong={open.wrong}
          autoFocus={autoFocus}
          onRestored={backup.restored}
          onClose={close}
        />
      );
  }
}
