import { useId, useState } from "react";
import { useT } from "../../../core/i18n/I18nProvider";
import type { FollowUpWhich, RunDetail } from "../../../core/runs-service";
import { Banner } from "../../../ui/Banner";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { SumBox } from "../../../ui/Reveal";
import { TextField } from "../../../ui/TextField";
import { usdShort } from "../runs-view";
import { minutesOf } from "./run-view";
import type { RunActions } from "./use-run-actions";

/**
 * «Start the run on N targets?» for «Retry failed» or «Run the rest» of an ended run: a new run under a new
 * permit with the same limits, opened only by the number of its targets typed exactly (ADR 0020). The words are the
 * new run's (RN03 `PermitDialog`); the reference's «50» in the title is the count.
 */
export function FollowUpDialog(props: {
  detail: RunDetail;
  actions: RunActions;
  which: FollowUpWhich;
  count: number;
}) {
  const { t, plural, lang } = useT();
  const id = useId();
  const [typed, setTyped] = useState("");
  const { detail, actions, count } = props;
  const matches = count > 0 && typed.trim() === String(count);
  const hours = Math.ceil(minutesOf(detail, Date.now()).given / 60);
  const limits = t("rn.perm.limits", {
    spend: usdShort(lang, detail.limit),
    actions: String(detail.actions.total ?? 0),
    hours: String(hours),
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && actions.open(null)}
      icon="key"
      title={t("rn.permit.title").replace(t("rn.permit.value"), String(count))}
      body={t("rn.permit.body")}
      footer={
        <>
          <Button kind="ghost" onClick={() => actions.open(null)}>
            {t("common.button.cancel")}
          </Button>
          <Button
            kind="primary"
            disabled={!matches}
            loading={actions.busy}
            onClick={() => void actions.followUp(props.which, count)}
          >
            {t("rn.permit.action")}
          </Button>
        </>
      }
    >
      <SumBox
        rows={[
          { key: t("rn.perm.sum.targets"), value: plural("rn.p.profiles", count) },
          { key: t("rn.perm.sum.limits"), value: limits },
        ]}
      />
      <TextField
        id={`${id}-typed`}
        label={t("rn.permit.prompt")}
        mono
        inputMode="numeric"
        autoComplete="off"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      {actions.failed ? <Banner tone="bad">{t("rn.error.text")}</Banner> : null}
    </Dialog>
  );
}
