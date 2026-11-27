import { useT } from "../../../core/i18n/I18nProvider";
import type { PluginInstalled, PluginsService } from "../../../core/plugins-service";
import type { InstallKind } from "../../../core/stub/stub-plugins";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { useReadyHold } from "../../../ui/ReadySignal";
import { type Ctx, checkingView, chooseView, type View } from "./InstallViews";
import { confirmView, refusedView } from "./ResultViews";
import { reached, type Start, useInstall, useStart } from "./use-install";

function viewOf(ctx: Ctx): View {
  const { step } = ctx.flow;
  if (step.kind === "pick" || step.kind === "picked") return chooseView(ctx, step);
  if (step.kind === "checking") return checkingView(ctx, step);
  if (step.kind === "confirm") return confirmView(ctx, step);
  return refusedView(ctx, step);
}

/**
 * Install a plugin (PL-03, PL04): choose a folder with the core's dialog → check the manifest and the hash (the
 * expected one compared whole) → read what it asks for, confirm the trust → install. Closing forgets the folder.
 */
export function InstallDialog(props: {
  service: PluginsService | undefined;
  kind: InstallKind;
  /** The step a reference state opens at; it also keeps the focus off the controls for the still shot. */
  start?: Start | undefined;
  onClose: () => void;
  onInstalled: (name: string, enabled: boolean) => void;
}) {
  const { t } = useT();
  const done = (installed: PluginInstalled) => props.onInstalled(installed.name, installed.enabled);
  const flow = useInstall(props.service, done);
  useStart(flow, props.start);
  useReadyHold(!reached(props.start, flow.step));
  const close = () => {
    void props.service?.forget();
    props.onClose();
  };
  const cancel = (
    <Button key="cancel" kind="ghost" onClick={close}>
      {t("common.button.cancel")}
    </Button>
  );
  const still = props.start !== undefined;
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : close())}
      size="md"
      autoFocus={!still}
      {...viewOf({ t, flow, kind: props.kind, still, cancel, close })}
    />
  );
}
