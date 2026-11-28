import { useT } from "../../../core/i18n/I18nProvider";
import type { RunDetail } from "../../../core/runs-service";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { FollowUpDialog } from "./FollowUpDialog";
import { countsOf } from "./run-view";
import type { RunActions } from "./use-run-actions";

/** «Stop this run?» (prototype overlay `run-stop`): the run ends now, the rest can be run later. */
function StopDialog(props: { actions: RunActions; autoFocus: boolean }) {
  const { t } = useT();
  const { actions } = props;
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && actions.open(null)}
      icon="stop"
      tone="danger"
      title={t("rn.stop.title")}
      body={t("rn.stop.body")}
      {...(props.autoFocus ? {} : { autoFocus: false })}
      footer={
        <>
          <Button kind="ghost" onClick={() => actions.open(null)}>
            {t("common.button.cancel")}
          </Button>
          <Button
            kind="danger"
            icon="stop"
            loading={actions.busy}
            onClick={() => void actions.stop()}
          >
            {t("rn.stop.action")}
          </Button>
        </>
      }
    />
  );
}

/** «Retry failed targets?» of a run that goes on (prototype overlay `run-retry`): within the same limits. */
function RetryDialog(props: { actions: RunActions; failed: number; autoFocus: boolean }) {
  const { t, plural } = useT();
  const { actions } = props;
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && actions.open(null)}
      icon="refresh"
      title={t("rn.retry.title")}
      body={plural("rn.retry.body", props.failed)}
      {...(props.autoFocus ? {} : { autoFocus: false })}
      footer={
        <>
          <Button kind="ghost" onClick={() => actions.open(null)}>
            {t("common.button.cancel")}
          </Button>
          <Button
            kind="primary"
            icon="refresh"
            loading={actions.busy}
            onClick={() => void actions.retry()}
          >
            {t("rn.retry.action")}
          </Button>
        </>
      }
    />
  );
}

/** The dialog the head opened; a reference state opens its dialog without taking the focus. */
export function RunDialogs(props: { detail: RunDetail; actions: RunActions; autoFocus: boolean }) {
  const { detail, actions, autoFocus } = props;
  const counts = countsOf(detail.targets);
  switch (actions.dialog) {
    case "stop":
      return <StopDialog actions={actions} autoFocus={autoFocus} />;
    case "retry":
      return <RetryDialog actions={actions} failed={counts.failed} autoFocus={autoFocus} />;
    case "again":
      return (
        <FollowUpDialog detail={detail} actions={actions} which="failed" count={counts.failed} />
      );
    case "rest":
      return (
        <FollowUpDialog
          detail={detail}
          actions={actions}
          which="rest"
          count={counts.queued + counts.stopped}
        />
      );
    default:
      return null;
  }
}
