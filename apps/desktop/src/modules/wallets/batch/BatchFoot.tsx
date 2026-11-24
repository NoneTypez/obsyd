import { useNavigate } from "react-router";
import { useT } from "../../../core/i18n/I18nProvider";
import { Button } from "../../../ui/Button";
import { leftOf } from "./batch-view";
import type { BatchFlow } from "./use-batch";

/** A random amount (a range) can be drawn again: «Reroll amounts». */
const isRandom = (amount: string) => /\d\s*-\s*\d/.test(amount);

/** The buttons of the queue: «Cancel batch» while it goes, «Close» and «Retry failed» or «Resume» once it stopped. */
function QueueFoot(props: { flow: BatchFlow; close: () => void }) {
  const { t } = useT();
  const { flow } = props;
  const state = flow.state;
  if (!state || state.phase === "running") {
    return (
      <Button kind="danger" icon="stop" onClick={flow.cancel} disabled={!state}>
        {t("wl.q.cancel")}
      </Button>
    );
  }
  const close = (kind: "ghost" | "primary") => (
    <Button kind={kind} onClick={props.close}>
      {t("wl.q.close")}
    </Button>
  );
  if (state.phase === "done") return close("primary");
  const partial = state.phase === "partial";
  return (
    <>
      {close("ghost")}
      <Button
        kind="primary"
        icon={partial ? "refresh" : "runs"}
        onClick={() => flow.askConfirm({ count: leftOf(state), resume: true })}
      >
        {t(partial ? "wl.q.retry" : "wl.q.resume")}
      </Button>
    </>
  );
}

/** The buttons of each step (prototype screens/batch.js `foot`). */
export function BatchFoot(props: {
  flow: BatchFlow;
  /** The batch came from the transfer dialog: «Back» from the preview returns there. */
  fromDialog: boolean;
  onPreview: (() => void) | null;
}) {
  const { t } = useT();
  const navigate = useNavigate();
  const { flow } = props;
  const toWallets = () => navigate("/wallets");
  if (flow.step === "config") {
    return (
      <>
        <Button kind="ghost" onClick={toWallets}>
          {t("wl.gen.back")}
        </Button>
        <Button kind="primary" disabled={!props.onPreview} onClick={() => props.onPreview?.()}>
          {t("wl.batch.next")}
        </Button>
      </>
    );
  }
  if (flow.step === "queue") return <QueueFoot flow={flow} close={toWallets} />;
  const back = (
    <Button
      kind="ghost"
      onClick={() => (props.fromDialog && flow.step === "preview" ? navigate(-1) : flow.back())}
    >
      {t("wl.batch.back")}
    </Button>
  );
  if (flow.step === "preview") {
    return (
      <>
        {back}
        {flow.request && isRandom(flow.request.amount) ? (
          <Button kind="ghost" icon="refresh" onClick={flow.reroll}>
            {t("tx.reroll")}
          </Button>
        ) : null}
        <Button kind="primary" disabled={!flow.preview?.ops.length} onClick={flow.toDryRun}>
          {t("wl.batch.dry")}
        </Button>
      </>
    );
  }
  const dry = flow.dry;
  return (
    <>
      {back}
      <Button
        kind="primary"
        icon="send"
        disabled={!dry?.preview.ops.length}
        onClick={() => dry && flow.askConfirm({ count: dry.preview.ops.length, resume: false })}
      >
        {t("wl.batch.send")}
      </Button>
    </>
  );
}
