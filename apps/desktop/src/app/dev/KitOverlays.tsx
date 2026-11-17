import { useT } from "../../core/i18n/I18nProvider";
import { Button } from "../../ui/Button";
import { Dialog, DialogClose } from "../../ui/Dialog";
import { Toast, ToastStack } from "../../ui/Toasts";
import { TypedConfirmDialog } from "../../ui/TypedConfirmDialog";

const noop = () => undefined;

// The overlays of the reference board open from `overlay=` of the stub core. They are still shots, so the focus
// does not jump into them (a dialog of the product takes it to its first control).
function KitConfirm(props: { danger: boolean }) {
  const { t } = useT();
  const key = props.danger ? "shell.dialog.danger" : "shell.dialog.confirm";
  return (
    <Dialog
      defaultOpen
      autoFocus={false}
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

function KitToasts() {
  const { t } = useT();
  return (
    <ToastStack>
      {(["success", "error", "warning"] as const).map((kind) => (
        <Toast
          key={kind}
          kind={kind}
          title={t(`shell.toast.${kind}.title`)}
          text={t(`shell.toast.${kind}.text`)}
          onClose={noop}
        />
      ))}
      <Toast
        kind="info"
        title={t("shell.toast.run.title")}
        text={t("shell.toast.run.text")}
        onClose={noop}
      />
    </ToastStack>
  );
}

/** The dialog or the toasts of the reference state, or nothing. */
export function KitOverlay(props: { overlay: string | undefined }) {
  const { t } = useT();
  switch (props.overlay) {
    case "dialog-confirm":
      return <KitConfirm danger={false} />;
    case "dialog-danger":
      return <KitConfirm danger />;
    case "dialog-typed":
      return (
        <TypedConfirmDialog
          defaultOpen
          autoFocus={false}
          title={t("shell.dialog.typed.title")}
          body={t("shell.dialog.typed.body")}
          prompt={t("shell.dialog.typed.prompt")}
          expected={t("shell.dialog.typed.value")}
          action={t("shell.dialog.typed.action")}
          onConfirm={noop}
        />
      );
    case "toasts":
      return <KitToasts />;
    default:
      return null;
  }
}
