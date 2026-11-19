import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { Dialog, DialogClose } from "../../ui/Dialog";
import { Drawer } from "../../ui/Drawer";
import { ExportDialog } from "../../ui/export/ExportDialog";
import { ToastProvider, useToasts } from "../../ui/Toasts";
import { TypedConfirmDialog } from "../../ui/TypedConfirmDialog";
import { KitCard, KitRow } from "./KitCard";

// Dev-only card of tasks C03 and C08: every dialog, the drawer, a toast and the export dialog, opened by buttons
// with developer labels.
function Confirm(props: { danger: boolean; label: string }) {
  const { t } = useT();
  const key = props.danger ? "shell.dialog.danger" : "shell.dialog.confirm";
  return (
    <Dialog
      trigger={<Button>{props.label}</Button>}
      tone={props.danger ? "danger" : "default"}
      icon={props.danger ? "trash" : "info"}
      title={t(`${key}.title`)}
      body={t(`${key}.body`)}
      footer={
        <>
          <DialogClose>
            <Button kind="ghost">{t("common.button.cancel")}</Button>
          </DialogClose>
          <DialogClose>
            <Button kind={props.danger ? "danger" : "primary"}>{t(`${key}.action`)}</Button>
          </DialogClose>
        </>
      }
    />
  );
}

function ToastButton() {
  const { t } = useT();
  const toasts = useToasts();
  const show = () =>
    toasts.show({
      kind: "success",
      title: t("shell.toast.success.title"),
      text: t("shell.toast.success.text"),
    });
  return <Button onClick={show}>Toast</Button>;
}

export function OverlaysPlayground() {
  const { t } = useT();
  return (
    <ToastProvider>
      <KitCard title="Overlays">
        <KitRow>
          <Confirm danger={false} label="Confirm" />
          <Confirm danger label="Danger" />
          <TypedConfirmDialog
            trigger={<Button>Typed</Button>}
            title={t("shell.dialog.typed.title")}
            body={t("shell.dialog.typed.body")}
            prompt={t("shell.dialog.typed.prompt")}
            expected={t("shell.dialog.typed.value")}
            action={t("shell.dialog.typed.action")}
            onConfirm={() => undefined}
          />
          <Drawer trigger={<Button>Drawer</Button>} title={t("dash.add.title")}>
            <p>{t("dash.action.add")}</p>
          </Drawer>
          <Drawer trigger={<Button>Wide drawer</Button>} size="lg" title={t("dash.add.title")}>
            <p>{t("dash.action.add")}</p>
          </Drawer>
          <ToastButton />
          <ExportDialog trigger={<Button>Export CSV</Button>} start={{ sets: ["wallets"] }} />
        </KitRow>
      </KitCard>
    </ToastProvider>
  );
}
